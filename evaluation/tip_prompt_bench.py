import os
import statistics
import time
from dotenv import load_dotenv
from google import genai
from google.genai import types

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
load_dotenv(os.path.join(ROOT_DIR, "python-service", ".env"))

client = genai.Client()
MODEL = "gemini-3.5-flash-lite"

OLD_PROMPT = (
    "You are a warm, supportive kannada tutor.\n"
    "The student tried to say: 'ನಮಸ್ಕಾರ'.\n"
    "What the speech recognition heard: 'ಸೊನ್ನೆ'.\n"
    "Diagnostic findings: You missed saying 'ನಮಸ್ಕಾರ'.\n"
    "Mistakes: Expected 'ನಮಸ್ಕಾರ' but heard 'ಸೊನ್ನೆ'\n\n"
    "Give a 1-sentence tip encouraging them and explaining clearly what they said "
    "vs what was missed (e.g. if they only said part of the word/phrase). Be direct, concise, and friendly."
)

SHORT_PROMPT = "Kannada tutor. Target: 'ನಮಸ್ಕಾರ'. Heard: 'ಸೊನ್ನೆ'. Give 1 short friendly tip."

VARIANTS = [
    ("current_prompt", OLD_PROMPT, None),
    ("short_prompt_80tok", SHORT_PROMPT, types.GenerateContentConfig(max_output_tokens=80)),
]

for label, prompt, cfg in VARIANTS:
    times = []
    tips = []
    for _ in range(5):
        t0 = time.perf_counter()
        if cfg is not None:
            r = client.models.generate_content(model=MODEL, contents=prompt, config=cfg)
        else:
            r = client.models.generate_content(model=MODEL, contents=prompt)
        times.append(time.perf_counter() - t0)
        tips.append((r.text or "").strip())
    print(f"=== {label} ===")
    print("  times_s :", [round(x, 3) for x in times])
    print(
        f"  mean={statistics.mean(times):.3f}s median={statistics.median(times):.3f}s "
        f"min={min(times):.3f}s max={max(times):.3f}s"
    )
    print(f"  sample  : {tips[0]}")
