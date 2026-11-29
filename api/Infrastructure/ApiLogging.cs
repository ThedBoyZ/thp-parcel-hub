using System.Diagnostics;
using System.Net;
using System.Threading.Channels;
using MongoDB.Bson;
using MongoDB.Bson.Serialization.Attributes;
using MongoDB.Driver;

namespace ParcelHub.Api.Infrastructure;

// บันทึกการเรียก API ลง MongoDB — เขียนแบบเบื้องหลัง (ไม่ทำให้คำขอช้าลง)
//   ไม่ตั้งค่า Mongo:ConnectionString → ปิดการบันทึก ระบบหลักทำงานต่อได้ตามปกติ

public sealed class MongoOptions
{
    public const string SectionName = "Mongo";

    public string? ConnectionString { get; init; }
    public string Database { get; init; } = "ParcelHubLogs";
    public string Collection { get; init; } = "apiLogs";
    public int RetentionDays { get; init; } = 30;
}

public sealed class ApiLogEntry
{
    [BsonId]
    public ObjectId Id { get; init; }
    public DateTime Timestamp { get; init; }
    public string Method { get; init; } = "";
    public string Path { get; init; } = "";
    public string? Endpoint { get; init; }      // รูปแบบ Route เช่น api/v1/parcels/{no}
    public int StatusCode { get; init; }
    public double DurationMs { get; init; }
    public string? Username { get; init; }
    public string? Role { get; init; }
    public string? ClientIp { get; init; }      // ปิดส่วนท้ายของ IP (PDPA)
}

public sealed class ApiLogStore
{
    private readonly IMongoCollection<ApiLogEntry>? _logs;

    public ApiLogStore(IConfiguration config, ILogger<ApiLogStore> logger)
    {
        var options = config.GetSection(MongoOptions.SectionName).Get<MongoOptions>() ?? new();
        if (string.IsNullOrWhiteSpace(options.ConnectionString))
        {
            logger.LogInformation("Mongo:ConnectionString ไม่ได้ตั้งค่า — ปิดการบันทึก API log");
            return;
        }

        var client = new MongoClient(options.ConnectionString);
        _logs = client.GetDatabase(options.Database).GetCollection<ApiLogEntry>(options.Collection);

        // ลบ log เก่าอัตโนมัติด้วย TTL index + index สำหรับเรียงตามเวลา
        _ = _logs.Indexes.CreateOneAsync(new CreateIndexModel<ApiLogEntry>(
            Builders<ApiLogEntry>.IndexKeys.Descending(x => x.Timestamp),
            new CreateIndexOptions { ExpireAfter = TimeSpan.FromDays(options.RetentionDays) }));
    }

    public bool Enabled => _logs is not null;

    public Task InsertManyAsync(IEnumerable<ApiLogEntry> entries, CancellationToken ct) =>
        _logs!.InsertManyAsync(entries, cancellationToken: ct);

    public async Task<IReadOnlyList<ApiLogEntry>> GetRecentAsync(int top, int? statusFrom, CancellationToken ct)
    {
        var filter = statusFrom is null
            ? Builders<ApiLogEntry>.Filter.Empty
            : Builders<ApiLogEntry>.Filter.Gte(x => x.StatusCode, statusFrom.Value);
        return await _logs!.Find(filter).SortByDescending(x => x.Timestamp).Limit(top).ToListAsync(ct);
    }

    // สรุปตาม Endpoint ในช่วงเวลา — Aggregation Pipeline ของ MongoDB
    public async Task<IReadOnlyList<ApiLogSummary>> GetSummaryAsync(DateTime since, CancellationToken ct)
    {
        var rows = await _logs!.Aggregate()
            .Match(x => x.Timestamp >= since)
            .Group(x => new { x.Method, x.Endpoint }, g => new
            {
                g.Key.Method,
                g.Key.Endpoint,
                Requests = g.Count(),
                Errors = g.Count(x => x.StatusCode >= 400),
                AvgMs = g.Average(x => x.DurationMs),
            })
            .SortByDescending(x => x.Requests)
            .ToListAsync(ct);

        return rows.Select(r => new ApiLogSummary(r.Method, r.Endpoint ?? "(ไม่พบเส้นทาง)", r.Requests, r.Errors,
            Math.Round(r.AvgMs, 1))).ToList();
    }
}

public sealed record ApiLogSummary(string Method, string Endpoint, int Requests, int Errors, double AvgMs);

// คิวในหน่วยความจำ: Middleware ใส่ → BackgroundService ดึงไปเขียนเป็นชุด
public sealed class ApiLogQueue
{
    private readonly Channel<ApiLogEntry> _channel = Channel.CreateBounded<ApiLogEntry>(
        new BoundedChannelOptions(5_000) { FullMode = BoundedChannelFullMode.DropOldest });

    public void Enqueue(ApiLogEntry entry) => _channel.Writer.TryWrite(entry);

    public ChannelReader<ApiLogEntry> Reader => _channel.Reader;
}

public sealed class ApiLogWriter(ApiLogQueue queue, ApiLogStore store, ILogger<ApiLogWriter> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!store.Enabled) return;

        var batch = new List<ApiLogEntry>(100);
        while (await queue.Reader.WaitToReadAsync(stoppingToken))
        {
            while (batch.Count < 100 && queue.Reader.TryRead(out var entry)) batch.Add(entry);
            try
            {
                await store.InsertManyAsync(batch, stoppingToken);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                logger.LogWarning(ex, "เขียน API log ลง MongoDB ไม่สำเร็จ ({Count} รายการ)", batch.Count);
            }
            batch.Clear();
        }
    }
}

public static class ApiLoggingExtensions
{
    public static IServiceCollection AddApiLogging(this IServiceCollection services)
    {
        services.AddSingleton<ApiLogStore>();
        services.AddSingleton<ApiLogQueue>();
        services.AddHostedService<ApiLogWriter>();
        return services;
    }

    // จับเวลาและผลของทุกคำขอที่ขึ้นต้นด้วย /api
    public static IApplicationBuilder UseApiLogging(this IApplicationBuilder app) =>
        app.Use(async (context, next) =>
        {
            if (!context.Request.Path.StartsWithSegments("/api"))
            {
                await next();
                return;
            }

            var started = Stopwatch.GetTimestamp();
            try
            {
                await next();
            }
            finally
            {
                var store = context.RequestServices.GetRequiredService<ApiLogStore>();
                if (store.Enabled)
                {
                    var endpoint = context.GetEndpoint() as RouteEndpoint;
                    context.RequestServices.GetRequiredService<ApiLogQueue>().Enqueue(new ApiLogEntry
                    {
                        Timestamp = DateTime.UtcNow,
                        Method = context.Request.Method,
                        Path = context.Request.Path.Value ?? "",
                        Endpoint = endpoint?.RoutePattern.RawText,
                        StatusCode = context.Response.StatusCode,
                        DurationMs = Math.Round(Stopwatch.GetElapsedTime(started).TotalMilliseconds, 2),
                        Username = context.User.FindFirst("unique_name")?.Value,
                        Role = context.User.FindFirst("role")?.Value,
                        ClientIp = MaskIp(context.Connection.RemoteIpAddress),
                    });
                }
            }
        });

    // 203.0.113.42 → 203.0.113.0 (เก็บพอใช้วิเคราะห์ แต่ไม่ระบุตัวบุคคล)
    private static string? MaskIp(IPAddress? ip)
    {
        if (ip is null) return null;
        if (ip.IsIPv4MappedToIPv6) ip = ip.MapToIPv4();
        var bytes = ip.GetAddressBytes();
        if (bytes.Length == 4) bytes[3] = 0;
        else for (var i = 8; i < bytes.Length; i++) bytes[i] = 0;
        return new IPAddress(bytes).ToString();
    }
}
