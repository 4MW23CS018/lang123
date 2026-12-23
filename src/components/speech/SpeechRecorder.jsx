// src/components/speech/SpeechRecorder.jsx
import { useState, useRef, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useAction } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { getFlaskUrl, setFlaskUrl, testFlaskConnection, ACTIVE_NGROK_URL, ACTIVE_RENDER_URL, ACTIVE_CLOUDFLARE_URL } from "../../lib/flaskConfig";
import PronunciationFeedback from "./PronunciationFeedback";
import WaveformVisualizer from "./WaveformVisualizer";
import ListenButton from "./ListenButton";
import Confetti from "react-confetti";
import { personalizePhrase } from "../../data/treeCurriculum";
import { useUiLanguage } from "../hooks/useUiLanguage";
import { getUiStrings } from "../../lib/uiStrings";

export default function SpeechRecorder({ phrase, displayPhrase, language, userId, lessonId, phonetics, onComplete }) {
  const { uiLanguage } = useUiLanguage();
  const pt = getUiStrings(uiLanguage).practice;
  const cleanPhrase = personalizePhrase(phrase);
  const cleanDisplayPhrase = personalizePhrase(displayPhrase || phrase);
  const cleanPhonetics = personalizePhrase(phonetics);

  // Extract pure native script (never show parenthetical English/transliteration in the primary native headline)
  const nativeHeadline = (cleanDisplayPhrase || cleanPhrase || "")
    .replace(/\(.*?\)/gs, "")
    .replace(/\[.*?\]/gs, "")
    .trim();

  // Extract pure phonetic transliteration
  let effectivePhonetics = (cleanPhonetics || "")
    .replace(/^\((.*)\)$/s, "$1")
    .trim();

  // If phonetics is empty or matches native headline, extract from displayPhrase parentheses if present
  if (!effectivePhonetics || effectivePhonetics === nativeHeadline) {
    const parenMatch = (displayPhrase || cleanDisplayPhrase || "").match(/\((.*?)\)/s);
    if (parenMatch && parenMatch[1]) {
      effectivePhonetics = parenMatch[1].trim();
    }
  }

  const navigate = useNavigate();
  const [recording, setRecording] = useState(false);
  const [audioBlob, setAudioBlob] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [tipLoading, setTipLoading] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [processingStage, setProcessingStage] = useState("");
  const [showConfig, setShowConfig] = useState(false);
  const [configUrl, setConfigUrl] = useState(getFlaskUrl());
  const [testResult, setTestResult] = useState(null);
  const [testing, setTesting] = useState(false);
  const [connectionError, setConnectionError] = useState(null);
  const attemptIdRef = useRef(0);
  const tipAbortRef = useRef(null);

  const handleTest = async (urlToTest) => {
    setTesting(true);
    setTestResult(null);
    const target = urlToTest || configUrl;
    const res = await testFlaskConnection(target);
    setTesting(false);
    setTestResult(res);
    if (res.ok) {
      setConnectionError(null);
    }
  };

  const handleApplyUrl = (urlToApply, andRetry = false) => {
    const clean = setFlaskUrl(urlToApply);
    setConfigUrl(clean);
    setConnectionError(null);
    setShowConfig(false);
    setTestResult(null);
    if (andRetry && audioBlob) {
      setTimeout(() => submit(), 60);
    }
  };

  const generateUploadUrl = useMutation(api.speech.generateUploadUrl);
  const saveAssessment = useMutation(api.speech.saveAssessment);
  const assessSpeech = useAction(api.speechAction.assessSpeech);

  const mediaRecorderRef = useRef(null);
  const chunksRef = useRef([]);
  const abortControllerRef = useRef(null);
  const [audioUrl, setAudioUrl] = useState(null);
  const [helperScriptPhonetics, setHelperScriptPhonetics] = useState("");

  // Automatically transliterate the native phrase into the learner's preferred script
  // (e.g. Tamil "வணக்கம்" -> Kannada "ವಣಕ್ಕಂ" when uiLanguage is Kannada)
  useEffect(() => {
    const srcText = effectivePhonetics || nativeHeadline || cleanPhrase;
    const srcLang = effectivePhonetics ? "iast" : (language || "").toLowerCase();
    const tgtLang = (uiLanguage || "English").toLowerCase();
    if (!srcText || tgtLang === "english" || tgtLang === (language || "").toLowerCase()) {
      return;
    }

    let cancelled = false;
    const flaskUrl = getFlaskUrl();
    fetch(`${flaskUrl}/transliterate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Bypass-Tunnel-Reminder": "true",
        "ngrok-skip-browser-warning": "true",
      },
      body: JSON.stringify({
        text: srcText.toLowerCase(),
        source_lang: srcLang,
        target_lang: tgtLang,
      }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data?.transliterated) {
          setHelperScriptPhonetics(data.transliterated);
        }
      })
      .catch(() => {
        if (!cancelled) setHelperScriptPhonetics("");
      });

    return () => {
      cancelled = true;
    };
  }, [effectivePhonetics, nativeHeadline, cleanPhrase, language, uiLanguage]);

  // Manage object URL for recorded audio preview
  useEffect(() => {
    if (!audioBlob) {
      setAudioUrl(null);
      return;
    }
    const url = URL.createObjectURL(audioBlob);
    setAudioUrl(url);
    return () => {
      try {
        URL.revokeObjectURL(url);
      } catch {}
    };
  }, [audioBlob]);

  // Gracefully release microphone and media recorder on route change or back navigation
  useEffect(() => {
    return () => {
      if (mediaRecorderRef.current) {
        try {
          if (mediaRecorderRef.current.state === "recording") {
            mediaRecorderRef.current.stop();
          }
        } catch {
          // Recorder may already be stopped during unmount cleanup.
        }
        try {
          mediaRecorderRef.current.stream?.getTracks().forEach((t) => t.stop());
        } catch {
          // Media tracks may already be released.
        }
      }
      if (abortControllerRef.current) {
        try {
          abortControllerRef.current.abort();
        } catch {
          // Abort on an already-settled request is safe to ignore.
        }
      }
      if (tipAbortRef.current) {
        try {
          tipAbortRef.current.abort();
        } catch {
          // Abort on an already-settled tip request is safe to ignore.
        }
      }
    };
  }, []);

  const start = async () => {
    attemptIdRef.current += 1;
    if (tipAbortRef.current) {
      try { tipAbortRef.current.abort(); } catch {}
      tipAbortRef.current = null;
    }
    setTipLoading(false);
    setFeedback(null);
    setAudioBlob(null);
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    mediaRecorderRef.current = new MediaRecorder(stream);
    chunksRef.current = [];
    mediaRecorderRef.current.ondataavailable = (e) => chunksRef.current.push(e.data);
    mediaRecorderRef.current.onstop = () => {
      const blob = new Blob(chunksRef.current, { type: "audio/webm" });
      setAudioBlob(blob);
    };
    mediaRecorderRef.current.start();
    setRecording(true);
  };

  const stop = () => {
    mediaRecorderRef.current.stop();
    mediaRecorderRef.current.stream.getTracks().forEach((t) => t.stop());
    setRecording(false);
  };

  const submit = async () => {
    if (!audioBlob) return;
    const myAttemptId = ++attemptIdRef.current;
    if (tipAbortRef.current) {
      try { tipAbortRef.current.abort(); } catch {}
      tipAbortRef.current = null;
    }
    setTipLoading(false);
    const submitStartMs = performance.now();
    setProcessing(true);
    setProcessingStage("Listening & evaluating pronunciation… ✨");

    const controller = new AbortController();
    abortControllerRef.current = controller;
    const timeoutId = setTimeout(() => controller.abort(), 20000);

    try {
      const base64 = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.readAsDataURL(audioBlob);
        reader.onloadend = () => resolve(reader.result.split(',')[1]);
        reader.onerror = reject;
      });

      const targetAssessPhrase = (cleanPhrase || nativeHeadline || "")
        .replace(/\(.*?\)/g, "")
        .replace(/\[.*?\]/g, "")
        .trim();

      // 1. Upload audio recording to Convex storage in parallel for history
      const storagePromise = generateUploadUrl()
        .then((uploadUrl) =>
          fetch(uploadUrl, {
            method: "POST",
            headers: { "Content-Type": audioBlob.type },
            body: audioBlob,
          })
        )
        .then((res) => (res.ok ? res.json() : {}))
        .then((data) => data.storageId || "")
        .catch(() => "");

      let assessment = null;
      const flaskUrl = getFlaskUrl();

      // 1. Primary: Evaluate with Whisper Speech Engine (Ngrok / Render)
      if (flaskUrl) {
        try {
          setProcessingStage("Evaluating speech with Whisper AI… 🎙️");
          const flaskResponse = await fetch(`${flaskUrl}/assess`, {
            method: "POST",
            headers: { 
              "Content-Type": "application/json", 
              "Bypass-Tunnel-Reminder": "true",
              "ngrok-skip-browser-warning": "true"
            },
            body: JSON.stringify({
              audio_base64: base64,
              phrase: targetAssessPhrase,
              phonetics: effectivePhonetics || cleanPhonetics,
              language
            }),
            signal: controller.signal,
          });

          if (flaskResponse.ok) {
            const flaskData = await flaskResponse.json();
            if (flaskData && typeof flaskData.accuracy === "number") {
              const storageId = await storagePromise;
              const { xpEarned } = await saveAssessment({
                userId, lessonId,
                transcription: flaskData.transcription || "",
                accuracy: flaskData.accuracy,
                audioStorageId: storageId || "",
              });
              assessment = { ...flaskData, xpEarned };
            }
          } else {
            console.warn("[SpeechRecorder] Speech server returned status:", flaskResponse.status);
          }
        } catch (flaskErr) {
          console.warn("[SpeechRecorder] Primary speech server call failed, trying Convex fallback:", flaskErr);
        }
      }

      // 2. Secondary Fallback: Cloud-native assessment via Convex action if Python server is unreachable
      if (!assessment) {
        try {
          const storageId = await storagePromise;
          setProcessingStage("Evaluating with Cloud AI… 🎯");
          assessment = await assessSpeech({
            userId,
            lessonId,
            phrase: targetAssessPhrase,
            phonetics: effectivePhonetics || cleanPhonetics,
            language,
            audioBase64: base64,
            mimeType: audioBlob.type,
            audioStorageId: storageId || "",
          });
        } catch (convexActionErr) {
          console.warn("[SpeechRecorder] Convex speech action also failed:", convexActionErr);
        }
      }

      clearTimeout(timeoutId);

      if (assessment) {
        const scoreReadyMs = Math.round(performance.now() - submitStartMs);
        console.log(`[SpeechRecorder] score_returned_ms=${scoreReadyMs} accuracy=${assessment.accuracy}`);
        setFeedback({ ...assessment, phonetics: cleanPhonetics });

        // Request async AI tip ONLY if a word is not correct (never blocks score or save)
        const hasMistake = Array.isArray(assessment.word_breakdown) &&
          assessment.word_breakdown.some((w) => w.status !== "correct");

        if (flaskUrl && hasMistake) {
          setTipLoading(true);
          const tipController = new AbortController();
          tipAbortRef.current = tipController;
          const tipTimeoutId = setTimeout(() => tipController.abort(), 15000);
          const tipStartMs = performance.now();

          fetch(`${flaskUrl}/tip`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Bypass-Tunnel-Reminder": "true",
              "ngrok-skip-browser-warning": "true",
            },
            body: JSON.stringify({
              expected: targetAssessPhrase,
              transcription: assessment.transcription || "",
              word_breakdown: assessment.word_breakdown,
              language,
              deterministic_tip: assessment.deterministic_tip || assessment.ai_tip || "",
            }),
            signal: tipController.signal,
          })
            .then((res) => (res.ok ? res.json() : null))
            .then((tipData) => {
              if (myAttemptId !== attemptIdRef.current) return;
              if (tipData?.ai_tip) {
                const tipTotalMs = Math.round(performance.now() - tipStartMs);
                console.log(
                  `[SpeechRecorder] ai_tip_returned_ms=${tipTotalMs} model=${tipData.model_used || "fallback"} failures=${JSON.stringify(tipData.failures || [])}`
                );
                setFeedback((prev) =>
                  prev ? { ...prev, ai_tip: tipData.ai_tip } : prev
                );
              }
            })
            .catch(() => {
              // Keep built-in deterministic tip on failure or 8s timeout
            })
            .finally(() => {
              clearTimeout(tipTimeoutId);
              if (myAttemptId === attemptIdRef.current) {
                setTipLoading(false);
              }
            });
        }
      } else {
        alert("We could not hear your speech clearly. Please try speaking a bit louder or closer to the microphone.");
      }
    } catch (err) {
      clearTimeout(timeoutId);
      console.error("Speech assessment failed:", err);
      alert("Pronunciation check took too long. Please speak clearly and try again.");
    } finally {
      setProcessing(false);
      setProcessingStage("");
    }
  };

  if (feedback) {
    const isSuccess = feedback.accuracy >= 80;

    const BreakdownView = () => (
      <div style={{ width: '100%', maxWidth: 440, margin: '0 auto' }}>
        {/* Faster-Whisper transcribed text */}
        {feedback.transcription && (
          <div style={{
            background: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)',
            borderRadius: 12, padding: '10px 16px', marginBottom: 18, textAlign: 'center',
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8
          }}>
            <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.8px' }}>
              You said:
            </span>
            <span style={{ color: 'var(--text-primary)', fontSize: 16, fontWeight: 700 }}>
              "{feedback.transcription}"
            </span>
          </div>
        )}

        {/* Word breakdown badges */}
        {feedback.word_breakdown && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center', marginBottom: 18 }}>
            {feedback.word_breakdown.map((w, i) => {
              const isCorrect = w.status === 'correct';
              const isPartial = w.status === 'partial';
              const isMis = w.status === 'mispronounced';
              const bg = isCorrect ? 'rgba(34,197,94,0.15)' : isPartial ? 'rgba(234,179,8,0.18)' : isMis ? 'rgba(245,158,11,0.15)' : 'rgba(239,68,68,0.15)';
              const color = isCorrect ? '#22c55e' : isPartial ? '#eab308' : isMis ? '#f59e0b' : '#ef4444';
              const border = isCorrect ? 'rgba(34,197,94,0.3)' : isPartial ? 'rgba(234,179,8,0.4)' : isMis ? 'rgba(245,158,11,0.3)' : 'rgba(239,68,68,0.3)';

              return (
                <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
                  <span style={{ 
                    padding: '6px 14px', borderRadius: 10, fontWeight: 700, fontSize: 16,
                    background: bg, color: color, border: `1px solid ${border}`,
                    display: 'inline-flex', alignItems: 'center', gap: 6
                  }}>
                    <span>{isCorrect ? '✓' : isPartial ? '◐' : isMis ? '⚠' : '✕'}</span>
                    {w.word}
                  </span>
                  {isPartial && w.missing_part && (
                    <span style={{ fontSize: 11, color: '#eab308', fontWeight: 600 }}>
                      missed: {w.missing_part}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Diagnostic detailed notes if partial or missing */}
        {feedback.word_breakdown?.some(w => w.status === 'partial' || (w.note && w.status !== 'correct')) && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 18 }}>
            {feedback.word_breakdown.filter(w => w.status === 'partial' || (w.note && w.status !== 'correct')).map((w, idx) => (
              <div key={idx} style={{
                fontSize: 13, padding: '8px 14px', borderRadius: 10,
                background: 'rgba(234,179,8,0.08)', border: '1px solid rgba(234,179,8,0.25)',
                color: 'var(--text-primary)', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                lineHeight: 1.4
              }}>
                <span style={{ fontWeight: 600 }}>{w.note || `Partial match on "${w.word}"`}</span>
              </div>
            ))}
          </div>
        )}
        
        {/* AI Tutor tip */}
        {feedback.ai_tip && (
          <div style={{
            background: 'var(--bg-elevated)', border: '1px solid var(--border-default)',
            padding: 16, borderRadius: 14, marginBottom: 24, textAlign: 'left',
            boxShadow: '0 4px 12px rgba(0,0,0,0.1)'
          }}>
            <p style={{ margin: 0, fontSize: 11, color: 'var(--purple, #a855f7)', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '1px', marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}>
              <span>💡</span> Tutor's Feedback
              {tipLoading && (
                <span style={{ marginLeft: 'auto', fontSize: 10, fontWeight: 600, textTransform: 'none', letterSpacing: 0, color: 'var(--text-muted)' }}>
                  Getting more feedback…
                </span>
              )}
            </p>
            <p style={{ margin: 0, fontSize: 15, color: 'var(--text-primary)', lineHeight: 1.5, fontWeight: 500 }}>
              {feedback.ai_tip}
            </p>
          </div>
        )}
      </div>
    );

    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', gap: 24, animation: 'fadeUp 0.4s var(--ease-out) forwards' }}>
        {isSuccess && <Confetti width={window.innerWidth} height={window.innerHeight} recycle={false} numberOfPieces={400} />}
        {isSuccess ? (
          <div style={{ textAlign: 'center', zIndex: 10 }}>
            <div style={{ fontSize: 80, animation: 'bouncePulse 2s infinite ease-in-out' }}>🎉</div>
            <h2 style={{ color: '#22c55e', fontSize: 32, fontWeight: 800, margin: '16px 0 24px' }}>Awesome Job!</h2>

            <BreakdownView />

            <div style={{ display: 'flex', gap: 16, justifyContent: 'center', marginBottom: 32 }}>
              <div style={{ background: 'var(--bg-elevated)', padding: '12px 24px', borderRadius: 16, border: '2px solid #eab308' }}>
                <span style={{ fontSize: 24, display: 'block', marginBottom: 4 }}>⭐</span>
                <span style={{ color: '#eab308', fontWeight: 800, fontSize: 18 }}>+{feedback.xpEarned} XP</span>
              </div>
              <div style={{ background: 'var(--bg-elevated)', padding: '12px 24px', borderRadius: 16, border: '2px solid #0ea5e9' }}>
                <span style={{ fontSize: 24, display: 'block', marginBottom: 4 }}>💎</span>
                <span style={{ color: '#0ea5e9', fontWeight: 800, fontSize: 18 }}>+{Math.max(1, Math.floor(feedback.xpEarned / 5))}</span>
              </div>
            </div>

            <button
              onClick={() => {
                if (onComplete) onComplete(true);
                navigate('/lessons');
              }}
              style={{
                background: '#22c55e', color: '#fff', border: 'none', borderRadius: 16,
                padding: '16px 48px', fontSize: 20, fontWeight: 800, cursor: 'pointer',
                boxShadow: '0 6px 0 #16a34a', transition: 'all 0.1s'
              }}
              onMouseEnter={e => e.currentTarget.style.transform = 'translateY(-2px)'}
              onMouseLeave={e => e.currentTarget.style.transform = 'none'}
              onMouseDown={e => { e.currentTarget.style.transform = 'translateY(6px)'; e.currentTarget.style.boxShadow = 'none'; }}
            >
              {pt.continueBtn}
            </button>
          </div>
        ) : (
          <div style={{ textAlign: 'center', zIndex: 10 }}>
            <div style={{ fontSize: 80 }}>😅</div>
            <h2 style={{ color: '#ef4444', fontSize: 32, fontWeight: 800, margin: '16px 0 24px' }}>Keep Trying!</h2>

            <BreakdownView />

            <button
              onClick={() => {
                setFeedback(null);
                setAudioBlob(null);
              }}
              style={{
                background: '#ef4444', color: '#fff', border: 'none', borderRadius: 16,
                padding: '16px 48px', fontSize: 20, fontWeight: 800, cursor: 'pointer',
                boxShadow: '0 6px 0 #dc2626', transition: 'all 0.1s'
              }}
              onMouseEnter={e => e.currentTarget.style.transform = 'translateY(-2px)'}
              onMouseLeave={e => e.currentTarget.style.transform = 'none'}
              onMouseDown={e => { e.currentTarget.style.transform = 'translateY(6px)'; e.currentTarget.style.boxShadow = 'none'; }}
            >
              {pt.tryAgain}
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '28px' }}>
      <style>{`
        @keyframes pulse-ring {
          0%   { transform: scale(1);   opacity: 0.6; }
          100% { transform: scale(1.55); opacity: 0; }
        }
        @keyframes spin { to { transform: rotate(360deg); } }
        @keyframes bouncePulse {
          0%, 100% { transform: scale(1); }
          50% { transform: scale(1.1); }
        }
      `}</style>

      {/* ── Phrase display ── */}
      <div className="glass-panel" style={{
        textAlign: 'center', padding: '32px 24px',
        position: 'relative', overflow: 'hidden',
      }}>
        <div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(circle at 50% 0%, rgba(46,204,113,0.08), transparent 60%)', pointerEvents: 'none' }} />
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
          <p style={{ color: 'var(--text-muted)', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '1.5px', margin: 0, fontWeight: '700' }}>
            {pt.challenge}
          </p>
          {import.meta.env.DEV && (
            <button
              type="button"
              onClick={() => { setShowConfig(prev => !prev); setConfigUrl(getFlaskUrl()); setTestResult(null); }}
              style={{
                background: 'rgba(255,255,255,0.06)', border: '1px solid var(--border-subtle)',
                borderRadius: 8, padding: '4px 10px', fontSize: 11, color: 'var(--text-secondary)',
                cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6
              }}
              title="Configure speech server URL"
            >
              <span>⚙️ Dev Server</span>
            </button>
          )}
        </div>
        <p style={{ color: 'var(--text-secondary)', fontSize: '13px', margin: '0 0 10px', fontWeight: '500' }}>
          {pt.listenRepeat}
        </p>
        {/* Large pure native script headline */}
        <p style={{
          color: 'var(--text-primary)', fontSize: 'clamp(22px, 4.5vw, 34px)',
          fontWeight: '800', margin: '0 0 8px', lineHeight: 1.35,
          letterSpacing: '-0.3px', overflowWrap: 'anywhere', wordBreak: 'break-word',
        }}>
          {nativeHeadline || cleanPhrase}
        </p>
        {/* Phonetics guide (in learner's preferred script when available) */}
        {(helperScriptPhonetics || effectivePhonetics) && (
          <p style={{
            color: 'var(--purple)', fontSize: 'clamp(14px, 2.5vw, 18px)',
            fontWeight: '600', fontStyle: helperScriptPhonetics ? 'normal' : 'italic',
            margin: '0 0 18px', letterSpacing: helperScriptPhonetics ? '0' : '1px',
          }}>
            🗣 {helperScriptPhonetics || effectivePhonetics}
          </p>
        )}
        {!(helperScriptPhonetics || effectivePhonetics) && <div style={{ marginBottom: 18 }} />}
        {/* Listen button */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
          <ListenButton phrase={nativeHeadline || cleanPhrase} displayPhrase={nativeHeadline} language={language} size={48} />
          <span style={{ color: 'var(--text-secondary)', fontSize: '13px', fontWeight: '500' }}>{pt.tapToHear}</span>
        </div>
      </div>

      {/* ── Pulsing record button ── */}
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '16px' }}>
        {!recording ? (
          <div style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            {/* Pulse rings */}
            {[0, 0.3, 0.6].map((delay, i) => (
              <div key={i} style={{
                position: 'absolute', width: '88px', height: '88px', borderRadius: '50%',
                border: '2px solid rgba(46,204,113,0.4)',
                animation: `pulse-ring 1.8s ease-out infinite`,
                animationDelay: `${delay}s`,
              }} />
            ))}
            <button onClick={start} style={{
              position: 'relative', width: '88px', height: '88px', borderRadius: '50%',
              background: 'linear-gradient(135deg, #2ecc71, #27ae60)',
              border: 'none', cursor: 'pointer',
              display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '4px',
              boxShadow: '0 0 40px rgba(46,204,113,0.4), 0 8px 24px rgba(0,0,0,0.3)',
              transition: 'transform 0.15s, box-shadow 0.15s',
              zIndex: 1,
            }}
              onMouseEnter={e => { e.currentTarget.style.transform = 'scale(1.06)'; e.currentTarget.style.boxShadow = '0 0 55px rgba(46,204,113,0.55), 0 12px 30px rgba(0,0,0,0.35)'; }}
              onMouseLeave={e => { e.currentTarget.style.transform = 'scale(1)'; e.currentTarget.style.boxShadow = '0 0 40px rgba(46,204,113,0.4), 0 8px 24px rgba(0,0,0,0.3)'; }}
            >
              <span style={{ fontSize: '26px' }}>🎤</span>
              <span style={{ color: '#000', fontSize: '9px', fontWeight: '800', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Record</span>
            </button>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px' }}>
            <button onClick={stop} style={{
              width: '88px', height: '88px', borderRadius: '50%',
              background: 'linear-gradient(135deg, #ef4444, #dc2626)',
              border: 'none', cursor: 'pointer',
              display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '4px',
              boxShadow: '0 0 40px rgba(239,68,68,0.45), 0 8px 24px rgba(0,0,0,0.3)',
              transition: 'transform 0.15s',
              animation: 'pulse-ring 1.5s ease-out infinite',
            }}
              onMouseEnter={e => e.currentTarget.style.transform = 'scale(1.06)'}
              onMouseLeave={e => e.currentTarget.style.transform = 'scale(1)'}
            >
              <div style={{ width: '22px', height: '22px', borderRadius: '5px', background: '#fff' }} />
              <span style={{ color: '#fff', fontSize: '9px', fontWeight: '800', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Stop</span>
            </button>
            <WaveformVisualizer isRecording={recording} />
            <p style={{ color: '#ef4444', fontSize: '13px', fontWeight: '600', margin: 0, animation: 'pulse-ring 1s ease-in-out infinite' }}>
              ● Recording…
            </p>
          </div>
        )}
      </div>

            {/* ── Dev Server Connection / Config Panel (Dev mode only) ── */}
      {showConfig && (
        <div className="glass-panel" style={{
          padding: '20px', borderRadius: '16px',
          background: connectionError ? 'rgba(239, 68, 68, 0.08)' : 'var(--bg-elevated)',
          border: connectionError ? '1px solid rgba(239, 68, 68, 0.35)' : '1px solid var(--border-subtle)',
          display: 'flex', flexDirection: 'column', gap: '14px',
          animation: 'fadeUp 0.3s var(--ease-out) forwards'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div>
              <h4 style={{ margin: '0 0 4px', fontSize: 15, fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 6 }}>
                <span>{testResult?.ok ? '✅' : connectionError ? '⚠️' : '⚙️'}</span> Speech Server Connection
              </h4>
              <p style={{ margin: 0, fontSize: 12, color: 'var(--text-secondary)' }}>
                {testResult?.ok
                  ? <span style={{ color: '#22c55e', fontWeight: 600 }}>Tunnel is online and ready! Click "Save URL &amp; Retry Assessment" below.</span>
                  : connectionError
                    ? <>Current tunnel <code style={{ color: '#f87171' }}>{getFlaskUrl()}</code> was unreachable when tested.</>
                    : <>Active backend endpoint: <code>{getFlaskUrl()}</code></>}
              </p>
            </div>
            <button
              type="button"
              onClick={() => { setShowConfig(false); setConnectionError(null); }}
              style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: 20, cursor: 'pointer', padding: '0 4px', lineHeight: 1 }}
            >
              ×
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 0.5 }}>
              Active Server or Tunnel URL:
            </label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                type="text"
                value={configUrl}
                onChange={(e) => setConfigUrl(e.target.value)}
                placeholder="https://...onrender.com or http://127.0.0.1:5000"
                style={{
                  flex: 1, padding: '10px 14px', borderRadius: 10,
                  background: 'var(--bg-elevated)', border: '1px solid var(--border-subtle)',
                  color: 'var(--text-primary)', fontSize: 13, outline: 'none'
                }}
              />
              <button
                type="button"
                onClick={() => handleTest(configUrl)}
                disabled={testing}
                style={{
                  padding: '10px 16px', borderRadius: 10, border: '1px solid var(--border-subtle)',
                  background: 'var(--bg-elevated)', color: 'var(--text-primary)',
                  fontWeight: 600, fontSize: 13, cursor: testing ? 'wait' : 'pointer',
                  whiteSpace: 'nowrap'
                }}
              >
                {testing ? 'Testing…' : 'Test Ping'}
              </button>
            </div>

            {testResult && (
              <div style={{
                fontSize: 12, padding: '8px 12px', borderRadius: 8,
                background: testResult.ok ? 'rgba(34, 197, 94, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                color: testResult.ok ? '#22c55e' : '#ef4444',
                fontWeight: 600
              }}>
                {testResult.ok ? `✅ Connected successfully! Response time: ${testResult.latency}ms` : `❌ Offline: ${testResult.error || 'Connection failed'}`}
              </div>
            )}
          </div>

          {/* Quick Presets */}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>Quick switch:</span>
            <button
              type="button"
              onClick={() => { setConfigUrl(ACTIVE_NGROK_URL); handleTest(ACTIVE_NGROK_URL); }}
              style={{
                background: 'rgba(34, 197, 94, 0.2)', border: '1px solid rgba(34, 197, 94, 0.4)',
                borderRadius: 6, padding: '4px 10px', fontSize: 11, color: '#22c55e', fontWeight: 700, cursor: 'pointer'
              }}
            >
              ⚡ Ngrok (Primary)
            </button>
            <button
              type="button"
              onClick={() => { setConfigUrl(ACTIVE_RENDER_URL); handleTest(ACTIVE_RENDER_URL); }}
              style={{
                background: 'rgba(14, 165, 233, 0.15)', border: '1px solid rgba(14, 165, 233, 0.35)',
                borderRadius: 6, padding: '4px 10px', fontSize: 11, color: '#0ea5e9', fontWeight: 700, cursor: 'pointer'
              }}
            >
              ☁️ Render Cloud
            </button>
            <button
              type="button"
              onClick={() => { setConfigUrl(ACTIVE_CLOUDFLARE_URL); handleTest(ACTIVE_CLOUDFLARE_URL); }}
              style={{
                background: 'rgba(255,255,255,0.06)', border: '1px solid var(--border-subtle)',
                borderRadius: 6, padding: '4px 10px', fontSize: 11, color: 'var(--text-secondary)', cursor: 'pointer'
              }}
            >
              Cloudflare
            </button>
            <button
              type="button"
              onClick={() => { setConfigUrl('http://127.0.0.1:5000'); handleTest('http://127.0.0.1:5000'); }}
              style={{
                background: 'rgba(255,255,255,0.06)', border: '1px solid var(--border-subtle)',
                borderRadius: 6, padding: '4px 10px', fontSize: 11, color: 'var(--text-primary)', cursor: 'pointer'
              }}
            >
              💻 Local (127.0.0.1:5000)
            </button>
            <button
              type="button"
              onClick={() => {
                const envUrl = import.meta.env.VITE_FLASK_URL || '';
                if (envUrl) {
                  setConfigUrl(envUrl);
                  handleTest(envUrl);
                }
              }}
              style={{
                background: 'rgba(255,255,255,0.06)', border: '1px solid var(--border-subtle)',
                borderRadius: 6, padding: '4px 10px', fontSize: 11, color: 'var(--text-primary)', cursor: 'pointer'
              }}
            >
              📄 From .env.production
            </button>
          </div>

          <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
            <button
              type="button"
              onClick={() => handleApplyUrl(configUrl, !!audioBlob)}
              style={{
                flex: 1, padding: '10px', borderRadius: 10, border: 'none',
                background: '#2ecc71', color: '#000', fontWeight: 700, fontSize: 13, cursor: 'pointer'
              }}
            >
              {audioBlob ? 'Save URL & Retry Assessment' : 'Save URL'}
            </button>
          </div>
        </div>
      )}

      {/* ── Recorded audio + submit ── */}
      {audioBlob && !recording && (
        <div className="glass-panel" style={{
          padding: '20px', display: 'flex', flexDirection: 'column', gap: '16px',
        }}>
          <div>
            <p style={{ color: 'var(--text-muted)', fontSize: '11px', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '1px', margin: '0 0 8px' }}>Your recording</p>
            <audio src={audioUrl || ""} controls style={{ width: '100%', height: '44px', borderRadius: '8px' }} />
          </div>
          <button
            onClick={submit}
            disabled={processing}
            style={{
              width: '100%', padding: '16px',
              background: processing ? 'rgba(46,204,113,0.4)' : '#2ecc71',
              border: 'none', borderRadius: '12px', color: '#000',
              fontWeight: '800', fontSize: '16px',
              cursor: processing ? 'not-allowed' : 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px',
              transition: 'background 0.2s, transform 0.15s',
            }}
            onMouseEnter={e => { if (!processing) { e.currentTarget.style.background = '#27ae60'; e.currentTarget.style.transform = 'translateY(-1px)'; } }}
            onMouseLeave={e => { if (!processing) { e.currentTarget.style.background = '#2ecc71'; e.currentTarget.style.transform = 'none'; } }}
          >
            {processing ? (
              <>
                <div style={{ width: '16px', height: '16px', border: '2px solid rgba(0,0,0,0.2)', borderTop: '2px solid #000', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
                <span>{processingStage || "Analyzing Pronunciation…"}</span>
              </>
            ) : (
              <>✨ Check Pronunciation →</>
            )}
          </button>
        </div>
      )}
    </div>
  );
}