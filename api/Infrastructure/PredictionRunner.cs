using System.Diagnostics;
using System.Text;
using System.Text.Json;
using ParcelHub.Api.Models;

namespace ParcelHub.Api.Infrastructure;

public sealed class MlOptions
{
    public const string SectionName = "Ml";

    public string PythonPath { get; init; } = "python";
    public string ScriptPath { get; init; } = "../ml/predict.py";
    public string MetricsPath { get; init; } = "../ml/model/metrics.json";
    public int TimeoutSeconds { get; init; } = 120;
}

public sealed class PredictionBusyException() : Exception("กำลังคำนวณความเสี่ยงอยู่ กรุณารอให้รอบเดิมเสร็จก่อน");

// สั่งรัน ml/predict.py เป็น Process แยก — ครั้งละรอบเดียว (Singleton + SemaphoreSlim)
public sealed class PredictionRunner(IConfiguration config, IWebHostEnvironment env, ILogger<PredictionRunner> logger)
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private readonly SemaphoreSlim _gate = new(1, 1);
    private readonly MlOptions _options = config.GetSection(MlOptions.SectionName).Get<MlOptions>() ?? new();

    public string MetricsFile => Resolve(_options.MetricsPath);

    public async Task<PredictionRunResult> RunAsync(CancellationToken ct)
    {
        if (!await _gate.WaitAsync(0, ct))
            throw new PredictionBusyException();

        try
        {
            var script = Resolve(_options.ScriptPath);
            var psi = new ProcessStartInfo(Resolve(_options.PythonPath), $"\"{script}\"")
            {
                WorkingDirectory = Path.GetDirectoryName(script)!,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                StandardOutputEncoding = Encoding.UTF8,
                StandardErrorEncoding = Encoding.UTF8,
                UseShellExecute = false,
                CreateNoWindow = true,
            };
            psi.Environment["PYTHONIOENCODING"] = "utf-8";

            using var process = Process.Start(psi)
                ?? throw new InvalidOperationException("เริ่ม predict.py ไม่สำเร็จ");

            var stdout = process.StandardOutput.ReadToEndAsync(ct);
            var stderr = process.StandardError.ReadToEndAsync(ct);

            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
            timeout.CancelAfter(TimeSpan.FromSeconds(_options.TimeoutSeconds));
            try
            {
                await process.WaitForExitAsync(timeout.Token);
            }
            catch (OperationCanceledException)
            {
                process.Kill(entireProcessTree: true);
                throw new TimeoutException($"predict.py ใช้เวลาเกิน {_options.TimeoutSeconds} วินาที");
            }

            if (process.ExitCode != 0)
            {
                logger.LogError("predict.py exit {Code}: {Error}", process.ExitCode, await stderr);
                throw new InvalidOperationException("predict.py ทำงานไม่สำเร็จ (ดูรายละเอียดใน Log ของเซิร์ฟเวอร์)");
            }

            var lastLine = (await stdout).Trim().Split('\n')[^1];
            return JsonSerializer.Deserialize<PredictionRunResult>(lastLine, Json)
                ?? throw new InvalidOperationException("อ่านผลจาก predict.py ไม่ได้");
        }
        finally
        {
            _gate.Release();
        }
    }

    // path ใน appsettings เทียบกับโฟลเดอร์ของ API (ContentRoot) ถ้าไม่ได้ระบุเต็ม
    private string Resolve(string path) =>
        Path.IsPathRooted(path) || !path.Contains('/') && !path.Contains('\\')
            ? path
            : Path.GetFullPath(Path.Combine(env.ContentRootPath, path));
}
