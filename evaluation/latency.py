"""
evaluation/latency.py
Runs 3 warm-up runs + 50 real assessments through the Flask /assess pipeline
and saves per-run stage timings, summary statistics, and environment metadata.

Does NOT modify any application code or existing data.
"""

import base64
import csv
import json
import os
import platform
import statistics
import sys
import time
from datetime import datetime, timezone

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
PY_SERVICE_DIR = os.path.join(ROOT_DIR, "python-service")
EVAL_DIR = os.path.dirname(os.path.abspath(__file__))

if PY_SERVICE_DIR not in sys.path:
    sys.path.insert(0, PY_SERVICE_DIR)

WARMUP_RUNS = 3
MEASURED_RUNS = 50
SAMPLE_AUDIO = os.path.join(PY_SERVICE_DIR, "test.mp3")
TARGET_PHRASE = "ನಮಸ್ಕಾರ"
TARGET_LANGUAGE = "kannada"


def percentile(sorted_vals, pct):
    if not sorted_vals:
        return None
    idx = (len(sorted_vals) - 1) * (pct / 100.0)
    lo = int(idx)
    hi = min(lo + 1, len(sorted_vals) - 1)
    frac = idx - lo
    return sorted_vals[lo] * (1.0 - frac) + sorted_vals[hi] * frac


def summarize(values):
    if not values:
        return {}
    s = sorted(values)
    return {
        "n": len(s),
        "mean": round(statistics.mean(s), 4),
        "sd": round(statistics.stdev(s), 4) if len(s) > 1 else 0.0,
        "median": round(statistics.median(s), 4),
        "p95": round(percentile(s, 95), 4),
        "min": round(s[0], 4),
        "max": round(s[-1], 4),
    }


def main():
    import audio_preprocessor
    import main as flask_main
    import pronunciation
    import transcription

    if not os.path.exists(SAMPLE_AUDIO):
        raise SystemExit(f"Sample audio not found: {SAMPLE_AUDIO}")

    with open(SAMPLE_AUDIO, "rb") as f:
        audio_bytes = f.read()
    audio_b64 = base64.b64encode(audio_bytes).decode("ascii")

    # Determine active transcription backend / model
    if hasattr(transcription, "MODEL_NAME"):
        active_model = f"faster-whisper ({transcription.MODEL_NAME})"
    else:
        active_model = "sarvam-ai (saarika:v2.5)"

    # Wrap pipeline stages in-memory only (no app files modified)
    stage_times = {}

    orig_preprocess = audio_preprocessor.preprocess
    orig_transcribe = flask_main.transcribe
    orig_assess = flask_main.assess

    def timed_preprocess(*args, **kwargs):
        t0 = time.perf_counter()
        result = orig_preprocess(*args, **kwargs)
        stage_times["preprocess_s"] = time.perf_counter() - t0
        if isinstance(result, tuple) and len(result) > 1 and isinstance(result[1], dict):
            stage_times["orig_duration_ms"] = result[1].get("original_duration_ms")
            stage_times["proc_duration_ms"] = result[1].get("processed_duration_ms")
        return result

    def timed_transcribe(*args, **kwargs):
        t0 = time.perf_counter()
        result = orig_transcribe(*args, **kwargs)
        stage_times["transcribe_s"] = time.perf_counter() - t0
        return result

    def timed_assess(*args, **kwargs):
        t0 = time.perf_counter()
        result = orig_assess(*args, **kwargs)
        stage_times["score_s"] = time.perf_counter() - t0
        return result

    audio_preprocessor.preprocess = timed_preprocess
    flask_main.transcribe = timed_transcribe
    flask_main.assess = timed_assess

    client = flask_main.app.test_client()
    payload = {
        "audio_base64": audio_b64,
        "phrase": TARGET_PHRASE,
        "language": TARGET_LANGUAGE,
    }

    print(f"Model/Backend : {active_model}")
    print(f"Sample audio  : {os.path.relpath(SAMPLE_AUDIO, ROOT_DIR)} ({len(audio_bytes)} bytes)")
    print(f"Warm-up runs  : {WARMUP_RUNS}")
    print(f"Measured runs : {MEASURED_RUNS}")
    print("Running warm-ups...")

    for i in range(WARMUP_RUNS):
        stage_times.clear()
        client.post("/assess", json=payload)

    rows = []
    print("Running measured assessments...")
    for run_idx in range(1, MEASURED_RUNS + 1):
        stage_times.clear()
        t_total_start = time.perf_counter()
        resp = client.post("/assess", json=payload)
        total_s = time.perf_counter() - t_total_start

        body = resp.get_json(silent=True) or {}
        row = {
            "run": run_idx,
            "http_status": resp.status_code,
            "total_s": round(total_s, 4),
            "preprocess_s": round(stage_times.get("preprocess_s", 0.0), 4),
            "transcribe_s": round(stage_times.get("transcribe_s", 0.0), 4),
            "score_s": round(stage_times.get("score_s", 0.0), 4),
            "orig_duration_ms": stage_times.get("orig_duration_ms"),
            "proc_duration_ms": stage_times.get("proc_duration_ms"),
            "accuracy": body.get("accuracy"),
            "transcription": body.get("transcription", ""),
            "error": body.get("error", ""),
        }
        rows.append(row)

    csv_path = os.path.join(EVAL_DIR, "latency_results.csv")
    fieldnames = [
        "run",
        "http_status",
        "total_s",
        "preprocess_s",
        "transcribe_s",
        "score_s",
        "orig_duration_ms",
        "proc_duration_ms",
        "accuracy",
        "transcription",
        "error",
    ]
    with open(csv_path, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)

    summary = {
        "timestamp_utc": datetime.now(timezone.utc).isoformat(),
        "model": active_model,
        "sample_audio": os.path.relpath(SAMPLE_AUDIO, ROOT_DIR),
        "sample_audio_bytes": len(audio_bytes),
        "warmup_runs": WARMUP_RUNS,
        "measured_runs": MEASURED_RUNS,
        "hardware": {
            "platform": platform.platform(),
            "processor": platform.processor(),
            "cpu_count": os.cpu_count(),
            "python_version": platform.python_version(),
        },
        "stats_seconds": {
            "total_s": summarize([r["total_s"] for r in rows]),
            "preprocess_s": summarize([r["preprocess_s"] for r in rows]),
            "transcribe_s": summarize([r["transcribe_s"] for r in rows]),
            "score_s": summarize([r["score_s"] for r in rows]),
        },
        "audio_durations_ms": {
            "original_ms": summarize([r["orig_duration_ms"] for r in rows if r["orig_duration_ms"] is not None]),
            "processed_ms": summarize([r["proc_duration_ms"] for r in rows if r["proc_duration_ms"] is not None]),
        },
        "not_measured_stages": [
            "Convex audio upload (generateUploadUrl + POST)",
            "Convex saveAssessment mutation",
            "Browser MediaRecorder encoding & UI rendering",
            "Public internet / ngrok tunnel round-trip",
        ],
    }

    summary_path = os.path.join(EVAL_DIR, "latency_summary.json")
    with open(summary_path, "w", encoding="utf-8") as f:
        json.dump(summary, f, indent=2, ensure_ascii=False)

    print(f"\nSaved per-run timings to: {csv_path}")
    print(f"Saved summary JSON to   : {summary_path}\n")
    print(json.dumps(summary, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
