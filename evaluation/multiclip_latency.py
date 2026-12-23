"""
evaluation/multiclip_latency.py
Runs real /assess and /tip timings across multiple existing clips of different
lengths and languages (Kannada & Tamil), saving exact per-run measurements.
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

CLIPS = [
    ("test_vowel.mp3", "kannada", "ಅ"),
    ("1.mp3", "kannada", "ನಮಸ್ಕಾರ"),
    ("2.mp3", "kannada", "ಧನ್ಯವಾದಗಳು"),
    ("test.mp3", "kannada", "ನಮಸ್ಕಾರ"),
    ("test_amma.mp3", "kannada", "ಅಮ್ಮ"),
    ("test2.mp3", "kannada", "ನೀವು ಹೇಗಿದ್ದೀರಿ"),
    ("test_ta.mp3", "tamil", "வணக்கம்"),
    ("test_ta2.mp3", "tamil", "எப்படி இருக்கிறீர்கள்"),
]
REPEATS_PER_CLIP = 3


def summarize(vals):
    if not vals:
        return {}
    s = sorted(vals)
    idx = (len(s) - 1) * 0.95
    lo, hi = int(idx), min(int(idx) + 1, len(s) - 1)
    p95 = s[lo] * (1.0 - (idx - lo)) + s[hi] * (idx - lo)
    return {
        "n": len(s),
        "mean": round(statistics.mean(s), 4),
        "sd": round(statistics.stdev(s), 4) if len(s) > 1 else 0.0,
        "median": round(statistics.median(s), 4),
        "p95": round(p95, 4),
        "min": round(s[0], 4),
        "max": round(s[-1], 4),
    }


def main():
    import audio_preprocessor
    import main as flask_main

    stage = {}
    orig_pre = audio_preprocessor.preprocess
    orig_tr = flask_main.transcribe

    def timed_pre(*args, **kwargs):
        t0 = time.perf_counter()
        res = orig_pre(*args, **kwargs)
        stage["preprocess_s"] = time.perf_counter() - t0
        if isinstance(res, tuple) and len(res) > 1 and isinstance(res[1], dict):
            stage["orig_ms"] = res[1].get("original_duration_ms")
            stage["proc_ms"] = res[1].get("processed_duration_ms")
        return res

    def timed_tr(*args, **kwargs):
        t0 = time.perf_counter()
        res = orig_tr(*args, **kwargs)
        stage["transcribe_s"] = time.perf_counter() - t0
        return res

    audio_preprocessor.preprocess = timed_pre
    flask_main.transcribe = timed_tr

    client = flask_main.app.test_client()
    rows = []

    for filename, lang, phrase in CLIPS:
        path = os.path.join(PY_SERVICE_DIR, filename)
        if not os.path.exists(path):
            continue
        with open(path, "rb") as f:
            raw = f.read()
        b64 = base64.b64encode(raw).decode("ascii")

        for rep in range(1, REPEATS_PER_CLIP + 1):
            stage.clear()
            t0 = time.perf_counter()
            r_assess = client.post(
                "/assess",
                json={"audio_base64": b64, "phrase": phrase, "language": lang},
            )
            assess_total_s = time.perf_counter() - t0
            body = r_assess.get_json(silent=True) or {}

            # Call /tip when any word is not correct
            wb = body.get("word_breakdown") or []
            has_mistake = any(w.get("status") != "correct" for w in wb)
            tip_s = None
            tip_model = ""
            tip_failures = ""
            tip_status = None
            if has_mistake:
                t1 = time.perf_counter()
                r_tip = client.post(
                    "/tip",
                    json={
                        "expected": phrase,
                        "transcription": body.get("transcription", ""),
                        "word_breakdown": wb,
                        "language": lang,
                        "deterministic_tip": body.get("deterministic_tip", ""),
                    },
                )
                tip_s = round(time.perf_counter() - t1, 4)
                tip_status = r_tip.status_code
                tip_body = r_tip.get_json(silent=True) or {}
                tip_model = tip_body.get("model_used") or "fallback"
                tip_failures = "; ".join(tip_body.get("failures") or [])

            rows.append({
                "clip": filename,
                "language": lang,
                "repeat": rep,
                "bytes": len(raw),
                "orig_ms": stage.get("orig_ms"),
                "proc_ms": stage.get("proc_ms"),
                "assess_status": r_assess.status_code,
                "preprocess_s": round(stage.get("preprocess_s", 0.0), 4),
                "transcribe_s": round(stage.get("transcribe_s", 0.0), 4),
                "score_s": round((body.get("score_elapsed_ms") or 0.0) / 1000.0, 4),
                "assess_total_s": round(assess_total_s, 4),
                "accuracy": body.get("accuracy"),
                "transcription": body.get("transcription", ""),
                "tip_called": has_mistake,
                "tip_status": tip_status,
                "tip_s": tip_s,
                "tip_model": tip_model,
                "tip_failures": tip_failures,
            })

    csv_path = os.path.join(EVAL_DIR, "multiclip_latency.csv")
    with open(csv_path, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        writer.writeheader()
        writer.writerows(rows)

    summary = {
        "timestamp_utc": datetime.now(timezone.utc).isoformat(),
        "total_runs": len(rows),
        "repeats_per_clip": REPEATS_PER_CLIP,
        "hardware": {
            "platform": platform.platform(),
            "processor": platform.processor(),
            "cpu_count": os.cpu_count(),
            "python_version": platform.python_version(),
        },
        "assess_total_s": summarize([r["assess_total_s"] for r in rows]),
        "preprocess_s": summarize([r["preprocess_s"] for r in rows]),
        "transcribe_s": summarize([r["transcribe_s"] for r in rows]),
        "score_s": summarize([r["score_s"] for r in rows]),
        "tip_s": summarize([r["tip_s"] for r in rows if r["tip_s"] is not None]),
    }

    summary_path = os.path.join(EVAL_DIR, "multiclip_summary.json")
    with open(summary_path, "w", encoding="utf-8") as f:
        json.dump(summary, f, indent=2, ensure_ascii=False)

    print(f"Saved: {csv_path}")
    print(f"Saved: {summary_path}")
    print(json.dumps(summary, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
