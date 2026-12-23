"""
evaluation/speech_eval.py
Evaluates real speech recordings listed in evaluation/manifest.csv through the
actual /assess pipeline, both with and without target-phrase prompting.

Manifest columns:
  file, speaker_id, language, phrase, attempt, human_reference_transcript, native_rating

Computes WER and CER strictly against human_reference_transcript (never phrase).
Does NOT modify any application code or existing data.
"""

import csv
import json
import os
import statistics
import sys
from collections import defaultdict

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
PY_SERVICE_DIR = os.path.join(ROOT_DIR, "python-service")
EVAL_DIR = os.path.dirname(os.path.abspath(__file__))

if PY_SERVICE_DIR not in sys.path:
    sys.path.insert(0, PY_SERVICE_DIR)


def levenshtein(seq_a, seq_b):
    m, n = len(seq_a), len(seq_b)
    dp = list(range(n + 1))
    for i in range(1, m + 1):
        prev = dp[0]
        dp[0] = i
        for j in range(1, n + 1):
            temp = dp[j]
            cost = 0 if seq_a[i - 1] == seq_b[j - 1] else 1
            dp[j] = min(dp[j] + 1, dp[j - 1] + 1, prev + cost)
            prev = temp
    return dp[n]


def compute_wer(reference, hypothesis):
    ref_words = (reference or "").strip().split()
    hyp_words = (hypothesis or "").strip().split()
    if not ref_words:
        return None
    return round(levenshtein(ref_words, hyp_words) / len(ref_words), 4)


def compute_cer(reference, hypothesis):
    ref_chars = list((reference or "").strip())
    hyp_chars = list((hypothesis or "").strip())
    if not ref_chars:
        return None
    return round(levenshtein(ref_chars, hyp_chars) / len(ref_chars), 4)


def group_summary(records, key):
    buckets = defaultdict(list)
    for r in records:
        buckets[r[key]].append(r)
    out = {}
    for k, items in sorted(buckets.items()):
        scores = [x["accuracy"] for x in items if x["accuracy"] is not None]
        wers = [x["wer"] for x in items if x["wer"] is not None]
        cers = [x["cer"] for x in items if x["cer"] is not None]
        failures = sum(1 for x in items if x["error"])
        out[str(k)] = {
            "count": len(items),
            "failures": failures,
            "mean_accuracy": round(statistics.mean(scores), 2) if scores else None,
            "mean_wer": round(statistics.mean(wers), 4) if wers else None,
            "mean_cer": round(statistics.mean(cers), 4) if cers else None,
        }
    return out


def load_fec49fd_transcribe():
    """Loads commit fec49fd's transcription.py in memory without modifying repo files."""
    import subprocess
    import types

    source = subprocess.check_output(
        ["git", "show", "fec49fd:python-service/transcription.py"],
        cwd=ROOT_DIR,
        text=True,
        encoding="utf-8",
    )
    mod = types.ModuleType("transcription_fec49fd")
    exec(compile(source, "fec49fd:python-service/transcription.py", "exec"), mod.__dict__)
    return mod.transcribe


def run_eval(manifest_path):
    from audio_preprocessor import preprocess
    from pronunciation import assess

    transcribe = load_fec49fd_transcribe()

    if not os.path.exists(manifest_path):
        raise SystemExit(
            f"Manifest not found: {manifest_path}\n"
            "Add your real recordings and create evaluation/manifest.csv "
            "(see evaluation/manifest.example.csv for the required columns)."
        )

    with open(manifest_path, "r", encoding="utf-8") as f:
        manifest_rows = list(csv.DictReader(f))

    if not manifest_rows:
        raise SystemExit(f"Manifest is empty: {manifest_path}")

    all_records = []
    for mode in ("with_prompt", "without_prompt"):
        use_prompt = mode == "with_prompt"
        for row in manifest_rows:
            audio_file = row["file"].strip()
            if not os.path.isabs(audio_file):
                audio_file = os.path.join(EVAL_DIR, audio_file)

            phrase = (row.get("phrase") or "").strip()
            language = (row.get("language") or "").strip().lower()
            human_ref = (row.get("human_reference_transcript") or "").strip()
            speaker_id = (row.get("speaker_id") or "").strip()
            attempt = (row.get("attempt") or "").strip()
            native_rating = (row.get("native_rating") or "").strip()

            record = {
                "mode": mode,
                "file": row["file"].strip(),
                "speaker_id": speaker_id,
                "language": language,
                "phrase": phrase,
                "attempt": attempt,
                "human_reference_transcript": human_ref,
                "native_rating": native_rating,
                "transcript": "",
                "accuracy": None,
                "wer": None,
                "cer": None,
                "error": "",
            }

            pre_path = None
            try:
                if not os.path.exists(audio_file):
                    raise FileNotFoundError(f"Audio file not found: {audio_file}")
                pre_path, _ = preprocess(audio_file)
                prompt_phrase = phrase if use_prompt else ""
                transcript = transcribe(pre_path, language, phrase=prompt_phrase)
                accuracy, _, _ = assess(transcript, phrase, "", language)
                record["transcript"] = transcript
                record["accuracy"] = accuracy
                record["wer"] = compute_wer(human_ref, transcript)
                record["cer"] = compute_cer(human_ref, transcript)
            except Exception as exc:
                record["error"] = str(exc)
            finally:
                if pre_path and os.path.exists(pre_path):
                    try:
                        os.remove(pre_path)
                    except OSError:
                        pass

            all_records.append(record)

    out_csv = os.path.join(EVAL_DIR, "speech_eval_results.csv")
    fieldnames = [
        "mode",
        "file",
        "speaker_id",
        "language",
        "phrase",
        "attempt",
        "human_reference_transcript",
        "native_rating",
        "transcript",
        "accuracy",
        "wer",
        "cer",
        "error",
    ]
    with open(out_csv, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(all_records)

    summary = {}
    for mode in ("with_prompt", "without_prompt"):
        subset = [r for r in all_records if r["mode"] == mode]
        summary[mode] = {
            "total_recordings": len(subset),
            "failures": sum(1 for r in subset if r["error"]),
            "by_phrase": group_summary(subset, "phrase"),
            "by_speaker": group_summary(subset, "speaker_id"),
            "by_language": group_summary(subset, "language"),
        }

    out_json = os.path.join(EVAL_DIR, "speech_eval_summary.json")
    with open(out_json, "w", encoding="utf-8") as f:
        json.dump(summary, f, indent=2, ensure_ascii=False)

    print(f"Saved per-recording results to: {out_csv}")
    print(f"Saved summary JSON to         : {out_json}")


if __name__ == "__main__":
    manifest = sys.argv[1] if len(sys.argv) > 1 else os.path.join(EVAL_DIR, "manifest.csv")
    run_eval(manifest)
