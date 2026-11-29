using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ParcelHub.Api.Auth;
using ParcelHub.Api.Data;
using ParcelHub.Api.Infrastructure;
using ParcelHub.Api.Models;

namespace ParcelHub.Api.Controllers;

// ความเสี่ยงล่าช้า — อ่านผลที่คำนวณไว้แล้วจากตาราง DelayPrediction (ไม่คำนวณสดทุกคำขอ)
[ApiController]
[Route("api/v1/predictions")]
[Authorize(Policy = Policies.StaffUp)]
[ProducesResponseType(StatusCodes.Status401Unauthorized)]
[ProducesResponseType(StatusCodes.Status403Forbidden)]
public sealed class PredictionsController(PredictionRepository predictions, PredictionRunner runner) : ControllerBase
{
    private static readonly string[] RiskLevels = ["High", "Medium", "Low"];

    // GET /api/v1/predictions?risk=High&top=200
    [HttpGet]
    [ProducesResponseType<IReadOnlyList<ParcelPrediction>>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    public async Task<ActionResult<IReadOnlyList<ParcelPrediction>>> GetLatest(
        [FromQuery] string? risk, [FromQuery] int top = 200)
    {
        if (risk is not null && !RiskLevels.Contains(risk))
            return Problem(statusCode: 400, title: "risk ต้องเป็น High, Medium หรือ Low");
        if (top is < 1 or > 5000)
            return Problem(statusCode: 400, title: "top ต้องอยู่ระหว่าง 1 ถึง 5000");

        return Ok(await predictions.GetLatestAsync(risk, top));
    }

    // GET /api/v1/predictions/summary — จำนวนแต่ละระดับในรอบล่าสุด
    [HttpGet("summary")]
    [ProducesResponseType<PredictionSummary>(StatusCodes.Status200OK)]
    public async Task<ActionResult<PredictionSummary>> GetSummary() =>
        Ok(await predictions.GetSummaryAsync() ?? new PredictionSummary());

    // GET /api/v1/predictions/model — ผลวัดโมเดลจาก ml/model/metrics.json
    [HttpGet("model")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetModelMetrics()
    {
        if (!System.IO.File.Exists(runner.MetricsFile))
            return Problem(statusCode: 404, title: "ไม่พบไฟล์ผลวัดโมเดล");

        await using var stream = System.IO.File.OpenRead(runner.MetricsFile);
        return Ok(await JsonDocument.ParseAsync(stream));
    }

    // GET /api/v1/predictions/EX123456789TH
    [HttpGet("{no}")]
    [ProducesResponseType<ParcelPrediction>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<ParcelPrediction>> GetByTrackingNo(string no)
    {
        no = TrackingNumber.Normalize(no);
        if (!TrackingNumber.IsValid(no))
            return Problem(statusCode: 400, title: "รูปแบบหมายเลขพัสดุไม่ถูกต้อง", detail: no);

        var prediction = await predictions.GetByTrackingNoAsync(no);
        return prediction is null
            ? Problem(statusCode: 404, title: "ไม่มีผลทำนายของพัสดุนี้ (อาจนำจ่ายแล้ว)", detail: no)
            : Ok(prediction);
    }

    // POST /api/v1/predictions/run — สั่ง predict.py คำนวณรอบใหม่ (ผู้ดูแลข้อมูลขึ้นไป)
    [HttpPost("run")]
    [Authorize(Policy = Policies.StewardUp)]
    [ProducesResponseType<PredictionRunResult>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<PredictionRunResult>> Run(CancellationToken ct)
    {
        try
        {
            return Ok(await runner.RunAsync(ct));
        }
        catch (PredictionBusyException ex)
        {
            return Problem(statusCode: 409, title: ex.Message);
        }
    }
}
