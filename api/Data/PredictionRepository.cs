using System.Data;
using Dapper;
using ParcelHub.Api.Models;

namespace ParcelHub.Api.Data;

// ผลทำนายความเสี่ยงล่าช้า (เขียนโดย ml/predict.py, อ่านอย่างเดียวที่ API)
public sealed class PredictionRepository(SqlConnectionFactory db)
{
    public async Task<PredictionSummary?> GetSummaryAsync()
    {
        using var conn = db.Create();
        return await conn.QuerySingleOrDefaultAsync<PredictionSummary>(
            "dbo.sp_GetPredictionSummary", commandType: CommandType.StoredProcedure);
    }

    public async Task<IReadOnlyList<ParcelPrediction>> GetLatestAsync(string? riskLevel, int top)
    {
        using var conn = db.Create();
        var rows = await conn.QueryAsync<ParcelPrediction>(
            "dbo.sp_GetLatestPredictions",
            new { RiskLevel = riskLevel, Top = top },
            commandType: CommandType.StoredProcedure);
        return rows.AsList();
    }

    public async Task<ParcelPrediction?> GetByTrackingNoAsync(string trackingNo)
    {
        using var conn = db.Create();
        return await conn.QuerySingleOrDefaultAsync<ParcelPrediction>(
            "dbo.sp_GetParcelPrediction",
            new { TrackingNo = trackingNo },
            commandType: CommandType.StoredProcedure);
    }
}
