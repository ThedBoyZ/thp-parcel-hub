"""
predict.py — ทำนายความเสี่ยงล่าช้าของพัสดุที่ยังไม่นำจ่าย แล้วบันทึกลง DelayPrediction
ข้อมูลจำลองเพื่อการนำเสนอ (Simulated data)

    python ml/predict.py

API เรียกสคริปต์นี้เมื่อกด "คำนวณความเสี่ยงใหม่" (POST /api/v1/predictions/run)
บรรทัดสุดท้ายที่พิมพ์ออกมาเป็น JSON สรุปผล ให้ API อ่านต่อ
"""

import json
import sys

import joblib
import numpy as np

from features import (FACTOR_OF, FEATURES, MODEL_PATH, add_features, connect, read_sp,
                      risk_level)


def top_factors(pipe, X, n: int = 3) -> list[str]:
    """
    ปัจจัยที่ดันความเสี่ยงขึ้นมากที่สุดของแต่ละชิ้น (Logistic Regression)
    ผลต่อชิ้น = น้ำหนัก × ค่า Feature (หลังปรับสเกล) แล้วรวมตามปัจจัย
    """
    pre = pipe.named_steps["pre"]
    coefs = pipe.named_steps["model"].coef_[0]
    names = [name.split("__", 1)[1] for name in pre.get_feature_names_out()]
    groups = [next(f for f in FACTOR_OF if n_.startswith(f)) for n_ in names]

    matrix = pre.transform(X)
    contrib = matrix.multiply(coefs).toarray() if hasattr(matrix, "multiply") else matrix * coefs

    factor_names = list(dict.fromkeys(FACTOR_OF[g] for g in groups))
    index = {f: [i for i, g in enumerate(groups) if FACTOR_OF[g] == f] for f in factor_names}
    per_factor = np.column_stack([contrib[:, idx].sum(axis=1) for idx in index.values()])

    result = []
    for row in per_factor:
        order = np.argsort(row)[::-1][:n]
        items = [{"factor": factor_names[i], "weight": round(float(row[i]), 3)}
                 for i in order if row[i] > 0]
        result.append(json.dumps(items, ensure_ascii=False))
    return result


def main() -> None:
    bundle = joblib.load(MODEL_PATH)
    pipe, version = bundle["pipeline"], bundle["version"]

    with connect() as conn:
        df = add_features(read_sp(conn, "dbo.sp_GetParcelsForPrediction"))
        if df.empty:
            print(json.dumps({"runId": None, "total": 0}))
            return

        X = df[FEATURES]
        prob = pipe.predict_proba(X)[:, 1]
        factors = top_factors(pipe, X)

        cur = conn.cursor()
        cur.execute("EXEC dbo.sp_NextPredictionRun")
        run_id = cur.fetchone()[0]

        rows = [
            (run_id, int(pid), round(float(p), 4), risk_level(p), f, version)
            for pid, p, f in zip(df["ParcelId"], prob, factors)
        ]
        cur.fast_executemany = True
        cur.executemany("EXEC dbo.sp_SavePrediction ?, ?, ?, ?, ?, ?", rows)
        conn.commit()                       # ทั้งรอบสำเร็จพร้อมกัน หรือไม่บันทึกเลย

    levels = [r[3] for r in rows]
    summary = {
        "runId": run_id,
        "modelVersion": version,
        "total": len(rows),
        "high": levels.count("High"),
        "medium": levels.count("Medium"),
        "low": levels.count("Low"),
    }
    print(json.dumps(summary))


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:               # ให้ API ได้ข้อความสั้น ๆ แทน Traceback ยาว
        print(f"predict.py failed: {exc}", file=sys.stderr)
        sys.exit(1)
