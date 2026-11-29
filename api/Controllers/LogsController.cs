using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ParcelHub.Api.Auth;
using ParcelHub.Api.Infrastructure;

namespace ParcelHub.Api.Controllers;

// บันทึกการเรียก API จาก MongoDB — ผู้ดูแลระบบเท่านั้น
[ApiController]
[Route("api/v1/logs")]
[Authorize(Policy = Policies.AdminOnly)]
[ProducesResponseType(StatusCodes.Status401Unauthorized)]
[ProducesResponseType(StatusCodes.Status403Forbidden)]
[ProducesResponseType(StatusCodes.Status503ServiceUnavailable)]
public sealed class LogsController(ApiLogStore store) : ControllerBase
{
    // GET /api/v1/logs?top=100&errorsOnly=true
    [HttpGet]
    [ProducesResponseType<IReadOnlyList<ApiLogEntry>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> GetRecent([FromQuery] int top = 100, [FromQuery] bool errorsOnly = false,
        CancellationToken ct = default)
    {
        if (!store.Enabled) return NotConfigured();
        if (top is < 1 or > 500) return Problem(statusCode: 400, title: "top ต้องอยู่ระหว่าง 1 ถึง 500");

        IReadOnlyList<ApiLogEntry> rows;
        try { rows = await store.GetRecentAsync(top, errorsOnly ? 400 : null, ct); }
        catch (TimeoutException) { return Unavailable(); }

        return Ok(rows.Select(r => new
        {
            id = r.Id.ToString(), r.Timestamp, r.Method, r.Path, r.Endpoint,
            r.StatusCode, r.DurationMs, r.Username, r.Role, r.ClientIp,
        }));
    }

    // GET /api/v1/logs/summary?hours=24
    [HttpGet("summary")]
    [ProducesResponseType<IReadOnlyList<ApiLogSummary>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> GetSummary([FromQuery] int hours = 24, CancellationToken ct = default)
    {
        if (!store.Enabled) return NotConfigured();
        if (hours is < 1 or > 720) return Problem(statusCode: 400, title: "hours ต้องอยู่ระหว่าง 1 ถึง 720");

        try { return Ok(await store.GetSummaryAsync(DateTime.UtcNow.AddHours(-hours), ct)); }
        catch (TimeoutException) { return Unavailable(); }
    }

    private ObjectResult Unavailable() =>
        Problem(statusCode: 503, title: "เชื่อมต่อ MongoDB ไม่ได้ในขณะนี้");

    private ObjectResult NotConfigured() =>
        Problem(statusCode: 503, title: "ยังไม่ได้เชื่อมต่อ MongoDB (Mongo:ConnectionString)");
}
