"""
features.py — ส่วนที่ใช้ร่วมกันระหว่าง train.py และ predict.py
ข้อมูลจำลองเพื่อการนำเสนอ (Simulated data)

อ่านข้อมูลผ่าน Stored Procedure และสร้าง Feature ชุดเดียวกันทั้งตอนฝึกและตอนทำนาย
(ถ้าสร้าง Feature คนละแบบ โมเดลจะทำนายผิดโดยไม่มี Error ให้เห็น)
"""

import os
from pathlib import Path

import pandas as pd
import pyodbc

DEFAULT_CONN = (
    "DRIVER={ODBC Driver 18 for SQL Server};"
    "SERVER=.\\SQLEXPRESS;DATABASE=ParcelHubDemo;"
    "Trusted_Connection=yes;TrustServerCertificate=yes;"
)

ML_DIR = Path(__file__).resolve().parent
MODEL_PATH = ML_DIR / "model" / "delay_model.joblib"
METRICS_PATH = ML_DIR / "model" / "metrics.json"

RANDOM_STATE = 42

# ปัจจัยที่ใช้ — ตัวเลข และ หมวดหมู่
NUMERIC = ["DistanceKm", "IsHeavy", "IsLateAccept", "IsPeakSeason"]
CATEGORICAL = ["ServiceType", "OriginBranchCode"]
FEATURES = NUMERIC + CATEGORICAL
TARGET = "IsDelayed"

# รวม Feature ย่อยเป็น "ปัจจัย" ที่คนอ่านเข้าใจ (ใช้แสดงในหน้า DelayRisk)
FACTOR_OF = {
    "DistanceKm": "distance",
    "IsHeavy": "weight",
    "IsLateAccept": "accept_time",
    "IsPeakSeason": "peak_season",
    "ServiceType": "service",
    "OriginBranchCode": "origin_branch",
}

# ระดับความเสี่ยงจากความน่าจะเป็น (อัตราล่าช้าเฉลี่ยของข้อมูล ~24%)
HIGH_THRESHOLD = 0.35
MEDIUM_THRESHOLD = 0.25


def connect() -> pyodbc.Connection:
    """Connection String จากตัวแปร PARCELHUB_ODBC (ถ้ามี) ไม่เช่นนั้นใช้เครื่องนี้"""
    return pyodbc.connect(os.environ.get("PARCELHUB_ODBC", DEFAULT_CONN))


def read_sp(conn: pyodbc.Connection, sp_name: str) -> pd.DataFrame:
    cur = conn.cursor()
    cur.execute(f"EXEC {sp_name}")
    columns = [c[0] for c in cur.description]
    return pd.DataFrame.from_records(cur.fetchall(), columns=columns)


def add_features(df: pd.DataFrame) -> pd.DataFrame:
    """แปลงคอลัมน์ดิบจาก SP เป็น Feature ที่โมเดลใช้"""
    accepted = pd.to_datetime(df["AcceptedAt"])
    out = df.copy()
    out["DistanceKm"] = out["DistanceKm"].astype(float)
    out["IsHeavy"] = (out["WeightGram"] > 5000).astype(int)          # หนักเกิน 5 กก.
    out["IsLateAccept"] = (accepted.dt.hour >= 15).astype(int)       # รับฝากหลัง 15:00 (ตกรอบรถ)
    out["IsPeakSeason"] = accepted.dt.month.isin([10, 11]).astype(int)
    return out


def risk_level(probability: float) -> str:
    if probability >= HIGH_THRESHOLD:
        return "High"
    if probability >= MEDIUM_THRESHOLD:
        return "Medium"
    return "Low"
