import base64
import os
import requests
from dotenv import load_dotenv

load_dotenv(os.path.join(os.path.dirname(__file__), ".env"))

SARVAM_STT_URL = "https://api.sarvam.ai/speech-to-text"
SARVAM_TTS_URL = "https://api.sarvam.ai/text-to-speech"

SARVAM_LANG_CODES = {
    "kannada": "kn-IN",
    "kn": "kn-IN",
    "tamil": "ta-IN",
    "ta": "ta-IN",
    "telugu": "te-IN",
    "te": "te-IN",
    "malayalam": "ml-IN",
    "ml": "ml-IN",
    "tulu": "kn-IN",
    "kodava": "kn-IN",
    "english": "en-IN",
    "en": "en-IN",
}


def get_sarvam_api_key():
    return (os.environ.get("SARVAM_API_KEY") or "").strip()


def sarvam_transcribe(audio_path, language_name="kannada"):
    """
    Transcribes audio using Sarvam AI Speech-to-Text (Saarika / Saaras).
    Returns transcript string on success, or None if SARVAM_API_KEY is missing or the call fails.
    """
    api_key = get_sarvam_api_key()
    if not api_key:
        return None

    lang_code = SARVAM_LANG_CODES.get((language_name or "kannada").strip().lower(), "kn-IN")

    try:
        with open(audio_path, "rb") as audio_file:
            files = {
                "file": (os.path.basename(audio_path) or "audio.wav", audio_file, "audio/wav"),
            }
            data = {
                "model": "saarika:v2.5",
                "language_code": lang_code,
            }
            headers = {
                "api-subscription-key": api_key,
            }
            resp = requests.post(
                SARVAM_STT_URL,
                headers=headers,
                data=data,
                files=files,
                timeout=15,
            )

        if resp.status_code != 200:
            print(f"[SARVAM STT WARN] HTTP {resp.status_code}: {resp.text[:200]}")
            return None

        payload = resp.json()
        transcript = (payload.get("transcript") or "").strip()
        print(f"[SARVAM STT SUCCESS] lang={lang_code} transcript={transcript!r}")
        return transcript
    except Exception as e:
        print(f"[SARVAM STT WARN] Failed: {e}")
        return None


def sarvam_tts(text, language_name="kannada", speaker="ishita"):
    """
    Synthesizes natural Indic speech using Sarvam AI Text-to-Speech (Bulbul).
    Returns raw WAV/MP3 audio bytes on success, or None if unavailable.
    """
    api_key = get_sarvam_api_key()
    if not api_key or not text:
        return None

    lang_code = SARVAM_LANG_CODES.get((language_name or "kannada").strip().lower(), "kn-IN")

    try:
        headers = {
            "api-subscription-key": api_key,
            "Content-Type": "application/json",
        }
        payload = {
            "inputs": [text],
            "target_language_code": lang_code,
            "speaker": speaker,
            "model": "bulbul:v3",
            "pace": 1.05,
            "speech_sample_rate": 22050,
            "enable_preprocessing": True,
        }
        resp = requests.post(
            SARVAM_TTS_URL,
            headers=headers,
            json=payload,
            timeout=15,
        )

        if resp.status_code != 200:
            print(f"[SARVAM TTS WARN] HTTP {resp.status_code}: {resp.text[:200]}")
            return None

        data = resp.json()
        audios = data.get("audios") or []
        if not audios:
            return None

        audio_bytes = base64.b64decode(audios[0])
        print(f"[SARVAM TTS SUCCESS] lang={lang_code} speaker={speaker} bytes={len(audio_bytes)}")
        return audio_bytes
    except Exception as e:
        print(f"[SARVAM TTS WARN] Failed: {e}")
        return None
