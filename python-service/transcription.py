"""
Speech transcription via Sarvam AI (Saarika v2.5).
Replaces local Faster-Whisper for fast startup, low RAM usage,
and high-accuracy Indic/Kannada speech recognition.
"""

from sarvam_client import sarvam_transcribe


def transcribe(audio_path, language_name=None, phrase="", phonetics=""):
    """
    Transcribes audio using Sarvam AI Speech-to-Text.
    Returns the recognized transcript string, or empty string if unavailable.
    """
    result = sarvam_transcribe(audio_path, language_name or "kannada")
    return result or ""
