/* =====================================================================
   05_predictions.sql — Parcel Data Service Hub
   ข้อมูลจำลองเพื่อการนำเสนอ (Simulated data)

   Stored Procedure ของโมเดลทำนายความเสี่ยงล่าช้า (ml/)
   · predict.py อ่าน/เขียนผ่าน SP เท่านั้น → บัญชีที่รันใช้สิทธิ์ EXECUTE อย่างเดียวได้
   · รันซ้ำได้ (CREATE OR ALTER)
   ===================================================================== */

USE ParcelHubDemo;
GO

-- 1) ข้อมูลฝึกโมเดล — พัสดุที่นำจ่ายแล้ว (รู้ผลแล้วว่าล่าช้าหรือไม่)
CREATE OR ALTER PROCEDURE dbo.sp_GetParcelsForTraining
AS
BEGIN
    SET NOCOUNT ON;

    SELECT  p.ParcelId,
            p.ServiceType,
            p.DistanceKm,
            p.WeightGram,
            p.AcceptedAt,
            o.BranchCode AS OriginBranchCode,
            o.Region     AS OriginRegion,
            d.Region     AS DestRegion,
            CAST(p.IsDelayed AS INT) AS IsDelayed
    FROM    dbo.Parcel p
    JOIN    dbo.Branch o ON o.BranchId = p.OriginBranchId
    JOIN    dbo.Branch d ON d.BranchId = p.DestBranchId
    WHERE   p.DeliveredAt IS NOT NULL;
END;
GO

-- 2) พัสดุที่ต้องทำนาย — ยังไม่นำจ่าย
CREATE OR ALTER PROCEDURE dbo.sp_GetParcelsForPrediction
AS
BEGIN
    SET NOCOUNT ON;

    SELECT  p.ParcelId,
            p.ServiceType,
            p.DistanceKm,
            p.WeightGram,
            p.AcceptedAt,
            o.BranchCode AS OriginBranchCode,
            o.Region     AS OriginRegion,
            d.Region     AS DestRegion
    FROM    dbo.Parcel p
    JOIN    dbo.Branch o ON o.BranchId = p.OriginBranchId
    JOIN    dbo.Branch d ON d.BranchId = p.DestBranchId
    WHERE   p.DeliveredAt IS NULL;
END;
GO

-- 3) เลขรอบการทำนายถัดไป (1 รอบ = 1 ครั้งที่กด "คำนวณความเสี่ยงใหม่")
CREATE OR ALTER PROCEDURE dbo.sp_NextPredictionRun
AS
BEGIN
    SET NOCOUNT ON;
    SELECT ISNULL(MAX(RunId), 0) + 1 AS RunId FROM dbo.DelayPrediction;
END;
GO

-- 4) บันทึกผลทำนาย 1 ชิ้น (predict.py เรียกแบบ executemany ในธุรกรรมเดียว)
CREATE OR ALTER PROCEDURE dbo.sp_SavePrediction
    @RunId        INT,
    @ParcelId     BIGINT,
    @Probability  DECIMAL(5,4),
    @RiskLevel    VARCHAR(6),
    @TopFactors   NVARCHAR(400),
    @ModelVersion VARCHAR(30)
AS
BEGIN
    SET NOCOUNT ON;

    INSERT INTO dbo.DelayPrediction (RunId, ParcelId, Probability, RiskLevel, TopFactors, ModelVersion)
    VALUES (@RunId, @ParcelId, @Probability, @RiskLevel, @TopFactors, @ModelVersion);
END;
GO

-- 5) สรุปรอบล่าสุด — GET /api/v1/predictions/summary (เจ้าหน้าที่ขึ้นไป)
CREATE OR ALTER PROCEDURE dbo.sp_GetPredictionSummary
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @RunId INT = (SELECT MAX(RunId) FROM dbo.DelayPrediction);

    SELECT  @RunId                                                  AS RunId,
            MAX(ModelVersion)                                       AS ModelVersion,
            MAX(PredictedAt)                                        AS PredictedAt,
            COUNT(*)                                                AS Total,
            SUM(CASE WHEN RiskLevel = 'High'   THEN 1 ELSE 0 END)   AS High,
            SUM(CASE WHEN RiskLevel = 'Medium' THEN 1 ELSE 0 END)   AS Medium,
            SUM(CASE WHEN RiskLevel = 'Low'    THEN 1 ELSE 0 END)   AS Low
    FROM    dbo.DelayPrediction
    WHERE   RunId = @RunId;
END;
GO

-- 6) รายการผลทำนายรอบล่าสุด — GET /api/v1/predictions (เจ้าหน้าที่ขึ้นไป)
--    ไม่มีข้อมูลส่วนบุคคล; เรียงจากเสี่ยงมากไปน้อย
CREATE OR ALTER PROCEDURE dbo.sp_GetLatestPredictions
    @RiskLevel VARCHAR(6) = NULL,       -- NULL = ทุกระดับ
    @Top       INT = 200
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @RunId INT = (SELECT MAX(RunId) FROM dbo.DelayPrediction);

    SELECT TOP (@Top)
            p.TrackingNo,
            p.ServiceType,
            p.CurrentStatus,
            p.DistanceKm,
            p.WeightGram,
            p.AcceptedAt,
            p.ExpectedDeliveryAt,
            o.BranchName  AS OriginBranch,
            o.Province    AS OriginProvince,
            d.Province    AS DestProvince,
            dp.Probability,
            dp.RiskLevel,
            dp.TopFactors
    FROM    dbo.DelayPrediction dp
    JOIN    dbo.Parcel p ON p.ParcelId = dp.ParcelId
    JOIN    dbo.Branch o ON o.BranchId = p.OriginBranchId
    JOIN    dbo.Branch d ON d.BranchId = p.DestBranchId
    WHERE   dp.RunId = @RunId
      AND   (@RiskLevel IS NULL OR dp.RiskLevel = @RiskLevel)
    ORDER BY dp.Probability DESC;
END;
GO

-- 7) ผลทำนายล่าสุดของพัสดุ 1 ชิ้น — GET /api/v1/predictions/{no} (ใช้ IX_DelayPrediction_ParcelId_RunId)
CREATE OR ALTER PROCEDURE dbo.sp_GetParcelPrediction
    @TrackingNo CHAR(13)
AS
BEGIN
    SET NOCOUNT ON;

    SELECT TOP (1)
            p.TrackingNo,
            p.ServiceType,
            p.CurrentStatus,
            p.DistanceKm,
            p.WeightGram,
            p.AcceptedAt,
            p.ExpectedDeliveryAt,
            o.BranchName  AS OriginBranch,
            o.Province    AS OriginProvince,
            d.Province    AS DestProvince,
            dp.Probability,
            dp.RiskLevel,
            dp.TopFactors
    FROM    dbo.Parcel p
    JOIN    dbo.DelayPrediction dp ON dp.ParcelId = p.ParcelId
    JOIN    dbo.Branch o ON o.BranchId = p.OriginBranchId
    JOIN    dbo.Branch d ON d.BranchId = p.DestBranchId
    WHERE   p.TrackingNo = @TrackingNo
    ORDER BY dp.RunId DESC;
END;
GO
