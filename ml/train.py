"""
train.py — ฝึกโมเดลทำนายความเสี่ยงล่าช้า
ข้อมูลจำลองเพื่อการนำเสนอ (Simulated data)

    python ml/train.py

1. อ่านพัสดุที่นำจ่ายแล้วจาก sp_GetParcelsForTraining
2. แบ่ง Train / Test 80:20 (stratify ให้สัดส่วนล่าช้าเท่ากัน, random_state คงที่)
3. เทียบ Logistic Regression กับ Random Forest
4. บันทึกโมเดลที่ใช้งาน → ml/model/delay_model.joblib และผลวัด → ml/model/metrics.json
"""

import json
from datetime import date

import joblib
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (accuracy_score, confusion_matrix, f1_score,
                             precision_score, recall_score, roc_auc_score)
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

from features import (CATEGORICAL, FEATURES, MEDIUM_THRESHOLD, METRICS_PATH, MODEL_PATH,
                      NUMERIC, RANDOM_STATE, TARGET, add_features, connect, read_sp)

# จุดตัด "ทำนายว่าล่าช้า" = ระดับ Medium ขึ้นไป (ใกล้อัตราล่าช้าเฉลี่ย ~24%)
# ถ้าใช้ 0.5 โมเดลแทบไม่ทายว่าล่าช้าเลย (Recall ต่ำมาก) เพราะข้อมูลไม่สมดุล
DECISION_THRESHOLD = MEDIUM_THRESHOLD


def build(model) -> Pipeline:
    pre = ColumnTransformer([
        ("num", StandardScaler(), NUMERIC),
        ("cat", OneHotEncoder(handle_unknown="ignore"), CATEGORICAL),
    ])
    return Pipeline([("pre", pre), ("model", model)])


def evaluate(pipe: Pipeline, X, y) -> dict:
    prob = pipe.predict_proba(X)[:, 1]
    pred = (prob >= DECISION_THRESHOLD).astype(int)
    tn, fp, fn, tp = confusion_matrix(y, pred).ravel()
    return {
        "accuracy": round(accuracy_score(y, pred), 4),
        "precision": round(precision_score(y, pred), 4),
        "recall": round(recall_score(y, pred), 4),
        "f1": round(f1_score(y, pred), 4),
        "rocAuc": round(roc_auc_score(y, prob), 4),
        "confusionMatrix": {"tn": int(tn), "fp": int(fp), "fn": int(fn), "tp": int(tp)},
    }


def top_coefficients(pipe: Pipeline, n: int = 8) -> list[dict]:
    """น้ำหนักของ Logistic Regression — ค่าบวก = เพิ่มโอกาสล่าช้า"""
    names = pipe.named_steps["pre"].get_feature_names_out()
    coefs = pipe.named_steps["model"].coef_[0]
    pairs = sorted(zip(names, coefs), key=lambda p: abs(p[1]), reverse=True)[:n]
    return [{"feature": name.split("__", 1)[1], "weight": round(float(w), 3)} for name, w in pairs]


def main() -> None:
    with connect() as conn:
        df = add_features(read_sp(conn, "dbo.sp_GetParcelsForTraining"))

    X, y = df[FEATURES], df[TARGET].astype(int)
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, stratify=y, random_state=RANDOM_STATE)

    candidates = {
        "Logistic Regression": build(LogisticRegression(max_iter=2000)),
        "Random Forest": build(RandomForestClassifier(
            n_estimators=200, min_samples_leaf=20, n_jobs=-1, random_state=RANDOM_STATE)),
    }

    results = {}
    for name, pipe in candidates.items():
        pipe.fit(X_train, y_train)
        results[name] = evaluate(pipe, X_test, y_test)
        r = results[name]
        print(f"{name:20s} AUC {r['rocAuc']:.3f} | Acc {r['accuracy']:.3f} | "
              f"Prec {r['precision']:.3f} | Recall {r['recall']:.3f}")

    # ใช้ Logistic Regression: ผลใกล้เคียง Random Forest แต่อธิบายได้ว่าแต่ละปัจจัยมีผลเท่าไร
    chosen = "Logistic Regression"
    model = candidates[chosen]
    version = f"lr-{date.today():%Y-%m-%d}"

    MODEL_PATH.parent.mkdir(exist_ok=True)
    joblib.dump({"pipeline": model, "version": version}, MODEL_PATH)

    metrics = {
        "modelVersion": version,
        "chosenModel": chosen,
        "trainRows": len(X_train),
        "testRows": len(X_test),
        "delayRate": round(float(y.mean()), 4),
        "decisionThreshold": DECISION_THRESHOLD,
        "randomState": RANDOM_STATE,
        "models": results,
        "topWeights": top_coefficients(model),
    }
    METRICS_PATH.write_text(json.dumps(metrics, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"บันทึก {MODEL_PATH.name} ({version}) และ {METRICS_PATH.name}")


if __name__ == "__main__":
    main()
