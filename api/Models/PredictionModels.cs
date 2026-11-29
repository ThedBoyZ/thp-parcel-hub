using System.Text.Json;
using System.Text.Json.Serialization;

namespace ParcelHub.Api.Models;

// แถวจาก sp_GetLatestPredictions / sp_GetParcelPrediction
public sealed class ParcelPrediction
{
    public string TrackingNo { get; init; } = "";
    public string ServiceType { get; init; } = "";
    public string CurrentStatus { get; init; } = "";
    public decimal DistanceKm { get; init; }
    public int WeightGram { get; init; }
    public DateTime AcceptedAt { get; init; }
    public DateTime ExpectedDeliveryAt { get; init; }
    public string OriginBranch { get; init; } = "";
    public string OriginProvince { get; init; } = "";
    public string DestProvince { get; init; } = "";
    public decimal Probability { get; init; }
    public string RiskLevel { get; init; } = "";

    [JsonIgnore]
    public string? TopFactors { get; init; }    // JSON จาก predict.py

    // ปัจจัยหลักที่ดันความเสี่ยงขึ้น (แปลงจาก JSON ในฐานข้อมูล)
    public IReadOnlyList<RiskFactor> Factors =>
        string.IsNullOrEmpty(TopFactors)
            ? []
            : JsonSerializer.Deserialize<List<RiskFactor>>(TopFactors) ?? [];
}

public sealed record RiskFactor(
    [property: JsonPropertyName("factor")] string Factor,
    [property: JsonPropertyName("weight")] decimal Weight);

// แถวจาก sp_GetPredictionSummary
public sealed class PredictionSummary
{
    public int? RunId { get; init; }
    public string? ModelVersion { get; init; }
    public DateTime? PredictedAt { get; init; }
    public int Total { get; init; }
    public int High { get; init; }
    public int Medium { get; init; }
    public int Low { get; init; }
}

// ผลจาก predict.py (บรรทัด JSON สุดท้าย)
public sealed record PredictionRunResult(
    int? RunId, string? ModelVersion, int Total, int High, int Medium, int Low);
