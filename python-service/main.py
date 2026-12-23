from flask import Flask, request, jsonify, send_file
from flask_cors import CORS
import base64
import binascii
import os
import io
import tempfile
from gtts import gTTS
from transcription import transcribe
from pronunciation import assess, get_ai_tip_with_meta
import time

app = Flask(__name__)

APP_ENV = os.getenv("APP_ENV", "development").strip().lower()

if APP_ENV not in ("development", "production"):
    raise RuntimeError(
        "APP_ENV must be either 'development' or 'production'"
    )
# to use less audio file size , max size 14 MB defined  
try:
    MAX_REQUEST_BYTES = int(
        os.getenv("MAX_REQUEST_BYTES", str(14 * 1024 * 1024))
    )
except ValueError as error:
    raise RuntimeError(
        "MAX_REQUEST_BYTES must be a positive integer"
    ) from error

if MAX_REQUEST_BYTES <= 0:
    raise RuntimeError(
        "MAX_REQUEST_BYTES must be a positive integer"
    )

app.config["MAX_CONTENT_LENGTH"] = MAX_REQUEST_BYTES

configured_origins = os.getenv("CORS_ALLOWED_ORIGINS", "")

allowed_origins = [
    origin.strip().rstrip("/")
    for origin in configured_origins.split(",")
    if origin.strip()
]

# Allow any origin if not explicitly configured so Vercel, localhost, and tunnels work
cors_origins = allowed_origins if allowed_origins else "*"

CORS(
    app,
    resources={
        r"/*": {
            "origins": "*",
            "methods": ["GET", "HEAD", "POST", "OPTIONS"],
            "allow_headers": "*",
            "expose_headers": "*",
        }
    },
)

@app.after_request
def add_cors_headers(response):
    origin = request.headers.get("Origin")
    if origin:
        response.headers["Access-Control-Allow-Origin"] = origin
    else:
        response.headers["Access-Control-Allow-Origin"] = "*"
    response.headers["Access-Control-Allow-Methods"] = "GET, HEAD, POST, OPTIONS, PUT, DELETE"
    response.headers["Access-Control-Allow-Headers"] = "*, Content-Type, Bypass-Tunnel-Reminder, ngrok-skip-browser-warning, Authorization, X-Requested-With, Origin, Accept"
    response.headers["Access-Control-Expose-Headers"] = "*"
    response.headers["Access-Control-Allow-Private-Network"] = "true"
    return response

LANGUAGE_CODES = {
    "kannada": "kn",
    "tamil": "ta",
    "telugu": "te",
    "malayalam": "ml",
    "tulu": "kn",     # Tulu uses Kannada script; closest TTS voice
    "kodava": "kn",   # Kodava uses Kannada script; closest TTS voice
}

@app.route('/assess', methods=['POST', 'OPTIONS'])
def assess_audio():
    if request.method == 'OPTIONS':
        return ('', 204)

    if not request.is_json:
        return jsonify({'error': 'Request body must be JSON'}), 400

    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({'error': 'Request body must be a JSON object'}), 400

    if 'audio_url' in data:
        return jsonify({'error': 'audio_url is not supported; send audio_base64'}), 400

    phrase = data.get('phrase')
    if not isinstance(phrase, str) or not phrase.strip():
        return jsonify({'error': 'phrase must be a nonempty string'}), 400

    language = data.get('language')
    if not isinstance(language, str) or not language.strip():
        return jsonify({'error': 'language must be a nonempty string'}), 400
    language = language.strip().lower()

    phonetics = data.get('phonetics', '')
    if not isinstance(phonetics, str):
        return jsonify({'error': 'phonetics must be a string'}), 400

    encoded_audio = data.get('audio_base64')
    if not isinstance(encoded_audio, str):
        return jsonify({'error': 'audio_base64 must be a string'}), 400

    try:
        audio_bytes = base64.b64decode(encoded_audio, validate=True)
    except (binascii.Error, ValueError):
        return jsonify({'error': 'audio_base64 must contain valid Base64 data'}), 400

    if not audio_bytes:
        return jsonify({'error': 'Audio data must not be empty'}), 400

    lang_code = LANGUAGE_CODES.get(language, language[:2])

    tmp_path = None
    preprocessed_path = None
    try:
        with tempfile.NamedTemporaryFile(delete=False) as tmp:
            tmp_path = tmp.name
            tmp.write(audio_bytes)

        print(f"[DEBUG] Processing audio file size: {os.path.getsize(tmp_path)} bytes for language '{language}'")

        # 1. Preprocess audio (format conversion, noise reduction, volume normalization, silence trimming)
        try:
            from audio_preprocessor import AudioPreprocessingError, preprocess
            preprocessed_path, _ = preprocess(tmp_path)
        except AudioPreprocessingError:
            return jsonify({'error': 'Audio is empty, corrupt, or unsupported'}), 400

        # 2. Local Whisper transcription (100% offline, zero rate limits, prompt-grounded)
        transcription = transcribe(preprocessed_path, language, phrase=phrase, phonetics=phonetics)

        
        # 3. Local scoring + deterministic tip immediately (never waits for Gemini)
        t_score_start = time.perf_counter()
        accuracy, word_breakdown, ai_tip = assess(
            transcription, phrase, phonetics, language, include_ai_tip=False
        )
        score_elapsed_ms = round((time.perf_counter() - t_score_start) * 1000, 2)
        print(f"[ASSESS] score_elapsed_ms={score_elapsed_ms} accuracy={accuracy} language={language}")

        return jsonify({
            'transcription': transcription,
            'accuracy': accuracy,
            'word_breakdown': word_breakdown,
            'ai_tip': ai_tip,
            'deterministic_tip': ai_tip,
            'score_elapsed_ms': score_elapsed_ms,
        })
    except Exception as e:
        import traceback
        traceback.print_exc()
        safe_error = str(e).encode('ascii', 'backslashreplace').decode('ascii')
        print(f"[ERROR] {safe_error}")
        return jsonify({'error': 'Audio assessment failed', 'details': safe_error}), 500
    finally:
        for path in (preprocessed_path, tmp_path):
            if path:
                try:
                    os.remove(path)
                except FileNotFoundError:
                    pass
                except OSError as cleanup_error:
                    print(f"[CLEANUP WARN] Could not remove temporary audio file: {cleanup_error}")


@app.route('/transcribe', methods=['POST', 'OPTIONS'])
def transcribe_audio():
    if request.method == 'OPTIONS':
        return ('', 204)

    data = request.json or {}
    language = data.get('language', '').lower()
    scenario = data.get('scenario', '')
    context = data.get('context', '')
    phrase_hint = data.get('phrase', '')

    if 'audio_base64' in data and data['audio_base64']:
        base64_len = len(data['audio_base64'])
        try:
            audio_bytes = base64.b64decode(data['audio_base64'], validate=True)
        except (binascii.Error, ValueError):
            return jsonify({'error': 'audio_base64 must contain valid Base64 data'}), 400
    else:
        return jsonify({'error': 'No audio provided'}), 400

    if not audio_bytes:
        return jsonify({'text': ''})

    tmp_path = None
    preprocessed_path = None
    try:
        with tempfile.NamedTemporaryFile(delete=False, suffix='.webm') as tmp:
            tmp.write(audio_bytes)
            tmp_path = tmp.name

        file_size = os.path.getsize(tmp_path)
        print(f"[TRANSCRIBE] Payload received: base64_chars={base64_len}, decoded_file_size={file_size} bytes, language='{language}', scenario='{scenario}'")

        if file_size < 300:
            print("[TRANSCRIBE WARN] Recorded audio file is too short/empty (< 300 bytes), skipping transcription")
            return jsonify({'text': ''})

        # 1. Preprocess audio (format conversion to 16kHz mono WAV, noise reduction, volume normalization, silence trimming)
        audio_to_transcribe = tmp_path
        try:
            from audio_preprocessor import AudioPreprocessingError, preprocess
            preprocessed_path, _ = preprocess(tmp_path)
            audio_to_transcribe = preprocessed_path
        except Exception as prep_err:
            print(f"[TRANSCRIBE WARN] Preprocessor skipped or fallback: {prep_err}")
            audio_to_transcribe = tmp_path

        # 2. Local Faster-Whisper transcription with prompt hinting
        hint = phrase_hint or context or ""
        transcribed_text = transcribe(audio_to_transcribe, language, phrase=hint, phonetics="")

        return jsonify({
            'text': transcribed_text
        })
    except Exception as e:
        safe_error = str(e).encode('ascii', 'backslashreplace').decode('ascii')
        print(f"[ERROR in /transcribe] {safe_error}")
        return jsonify({'error': safe_error}), 500
    finally:
        for p in (preprocessed_path, tmp_path):
            if p and os.path.exists(p):
                try:
                    os.remove(p)
                except OSError:
                    pass


EDGE_VOICES = {
    "kannada": "kn-IN-SapnaNeural",
    "tamil": "ta-IN-PallaviNeural",
    "telugu": "te-IN-MohanNeural",
    "malayalam": "ml-IN-MidhunNeural",
    "tulu": "kn-IN-SapnaNeural",
    "kodava": "kn-IN-SapnaNeural",
    "english": "en-IN-NeerjaNeural",
}

@app.route('/tts', methods=['POST', 'OPTIONS'])
def text_to_speech():
    if request.method == 'OPTIONS':
        return ('', 204)
    """Generate audio pronunciation for a phrase in the given language."""
    data = request.json or {}
    phrase = data.get('phrase', '')
    language = data.get('language', '').lower()

    if not phrase:
        return jsonify({'error': 'No phrase provided'}), 400

    import re
    cleaned_phrase = re.sub(r'\(.*?\)', '', phrase).strip()
    if not cleaned_phrase:
        cleaned_phrase = phrase

    # 0. Primary (when SARVAM_API_KEY is configured): Sarvam AI Bulbul v3 TTS
    try:
        from sarvam_client import sarvam_tts
        speaker = (os.environ.get("SARVAM_SPEAKER") or "ishita").strip()
        sarvam_audio = sarvam_tts(cleaned_phrase, language, speaker=speaker)
        if sarvam_audio:
            return send_file(
                io.BytesIO(sarvam_audio),
                mimetype='audio/wav',
                as_attachment=False,
                download_name='pronunciation.wav'
            )
    except Exception as sarvam_err:
        print(f"[TTS WARN] Sarvam TTS failed ({sarvam_err}), falling back to Edge Neural TTS...")

    # 1. Secondary: High-fidelity Studio Neural TTS via edge-tts (Azure Neural Voice, 100% free, natural accent)
    voice = EDGE_VOICES.get(language, "kn-IN-SapnaNeural")
    try:
        import asyncio
        import edge_tts

        async def _synthesize():
            comm = edge_tts.Communicate(cleaned_phrase, voice)
            buf = io.BytesIO()
            async for chunk in comm.stream():
                if chunk['type'] == 'audio':
                    buf.write(chunk['data'])
            buf.seek(0)
            return buf

        audio_buf = asyncio.run(_synthesize())
        if audio_buf and audio_buf.getbuffer().nbytes > 0:
            return send_file(
                audio_buf,
                mimetype='audio/mpeg',
                as_attachment=False,
                download_name='pronunciation.mp3'
            )
    except Exception as edge_err:
        print(f"[TTS WARN] Edge Neural TTS failed ({edge_err}), falling back to gTTS...")

    # 2. Secondary fallback: Native gTTS
    lang_code = LANGUAGE_CODES.get(language, language[:2])
    try:
        tts = gTTS(text=cleaned_phrase, lang=lang_code, slow=True)
        audio_buffer = io.BytesIO()
        tts.write_to_fp(audio_buffer)
        audio_buffer.seek(0)
        return send_file(
            audio_buffer,
            mimetype='audio/mpeg',
            as_attachment=False,
            download_name='pronunciation.mp3'
        )
    except Exception as e:
        print(f"[TTS ERROR] gTTS generation failed: {e}")
        return jsonify({'error': str(e)}), 500


@app.route('/tip', methods=['POST', 'OPTIONS'])
def generate_tip():
    if request.method == 'OPTIONS':
        return ('', 204)

    if not request.is_json:
        return jsonify({'error': 'Request body must be JSON'}), 400

    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({'error': 'Request body must be a JSON object'}), 400

    MAX_TEXT_LEN = 500
    MAX_WORDS = 50

    expected = data.get('expected')
    transcription = data.get('transcription', '')
    language = data.get('language', 'kannada')
    deterministic_tip = data.get('deterministic_tip')
    word_breakdown = data.get('word_breakdown')

    if not isinstance(expected, str) or not expected.strip() or len(expected) > MAX_TEXT_LEN:
        return jsonify({'error': f'expected must be a nonempty string up to {MAX_TEXT_LEN} chars'}), 400
    if not isinstance(transcription, str) or len(transcription) > MAX_TEXT_LEN:
        return jsonify({'error': f'transcription must be a string up to {MAX_TEXT_LEN} chars'}), 400
    if not isinstance(language, str) or not language.strip() or len(language) > 40:
        return jsonify({'error': 'language must be a valid string'}), 400
    if deterministic_tip is not None and (not isinstance(deterministic_tip, str) or len(deterministic_tip) > MAX_TEXT_LEN):
        return jsonify({'error': f'deterministic_tip must be a string up to {MAX_TEXT_LEN} chars'}), 400
    if not isinstance(word_breakdown, list) or len(word_breakdown) > MAX_WORDS:
        return jsonify({'error': f'word_breakdown must be a list of at most {MAX_WORDS} items'}), 400

    ai_tip, model_used, failures, tip_elapsed_ms = get_ai_tip_with_meta(
        expected.strip(),
        transcription.strip(),
        word_breakdown,
        language.strip().lower(),
        deterministic_tip=deterministic_tip,
        budget_seconds=14.0,
    )
    print(f"[TIP] tip_elapsed_ms={tip_elapsed_ms} model_used={model_used} failures={failures}")

    return jsonify({
        'ai_tip': ai_tip,
        'model_used': model_used,
        'failures': failures,
        'tip_elapsed_ms': tip_elapsed_ms,
    })


@app.route('/transliterate', methods=['POST', 'OPTIONS'])
def transliterate_text():
    if request.method == 'OPTIONS':
        return ('', 204)

    data = request.get_json(silent=True) or {}
    text = (data.get('text') or '').strip()
    source_lang = (data.get('source_lang') or '').strip().lower()
    target_lang = (data.get('target_lang') or '').strip().lower()

    if not text or not source_lang or not target_lang:
        return jsonify({'error': 'text, source_lang, and target_lang are required'}), 400

    try:
        from indic_transliteration import sanscript
        from indic_transliteration.sanscript import transliterate

        script_map = {
            'kannada': sanscript.KANNADA,
            'tulu': sanscript.KANNADA,
            'kodava': sanscript.KANNADA,
            'tamil': sanscript.TAMIL,
            'telugu': sanscript.TELUGU,
            'malayalam': sanscript.MALAYALAM,
            'hindi': sanscript.DEVANAGARI,
            'iast': sanscript.IAST,
            'itrans': sanscript.ITRANS,
        }
        src_script = script_map.get(source_lang)
        tgt_script = script_map.get(target_lang)
        if not src_script or not tgt_script:
            return jsonify({'transliterated': text})

        out = transliterate(text, src_script, tgt_script)
        return jsonify({'transliterated': out})
    except Exception as e:
        return jsonify({'error': str(e), 'transliterated': text}), 500


@app.route('/agent/chat', methods=['POST', 'OPTIONS'])
def agent_chat():
    if request.method == 'OPTIONS':
        return ('', 204)

    data = request.get_json(silent=True) or {}
    message = (data.get('message') or '').strip()
    if not message:
        return jsonify({'error': 'message must be a nonempty string'}), 400

    from dotenv import load_dotenv
    load_dotenv(os.path.join(os.path.dirname(__file__), '.env'))
    api_key = (os.environ.get('SARVAM_API_KEY') or '').strip()
    if not api_key:
        return jsonify({'error': 'SARVAM_API_KEY is not configured'}), 503

    scenario_context = (data.get('scenarioContext') or (
        "You are Ananya, a friendly 20-year-old college student in Karnataka meeting a new student "
        "near the college veranda at 9 AM. Speak warm, natural everyday Kannada in 1-2 short sentences."
    )).strip()

    try:
        from sarvamai import SarvamAI

        client = SarvamAI(api_subscription_key=api_key)
        response = client.chat.completions(
            model="sarvam-105b-conversations",
            messages=[
                {"role": "system", "content": scenario_context},
                {"role": "user", "content": message},
            ],
        )
        reply = response.choices[0].message.content.strip()
        return jsonify({'reply': reply, 'model': 'sarvam-105b-conversations'})
    except Exception as e:
        safe_e = str(e).encode('ascii', 'backslashreplace').decode('ascii')
        print(f"[SARVAM AGENT ERROR] {safe_e}")
        return jsonify({'error': 'Sarvam chat request failed', 'details': safe_e}), 502


@app.route('/', methods=['GET', 'OPTIONS'])
@app.route('/health', methods=['GET', 'OPTIONS'])
@app.route('/healthz', methods=['GET', 'OPTIONS'])
def health():
    if request.method == 'OPTIONS':
        return ('', 204)
    return jsonify({'status': 'ok', 'service': 'langbridge-speech-service'})

@app.errorhandler(413)
def request_too_large(error):
    return jsonify({"error": "Your Request is too large"}), 413

if __name__ == '__main__':
    port = int(os.environ.get("PORT", 5000))
    app.run(host="0.0.0.0", port=port, debug=False)