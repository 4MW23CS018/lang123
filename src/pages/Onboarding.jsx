import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation } from "convex/react";
import { ArrowLeft, Check, AlertCircle, RotateCcw } from "lucide-react";
import { api } from "../../convex/_generated/api";
import { useLanguage, SOUTH_INDIAN_LANGUAGES, getLocalizedLanguageName } from "../components/hooks/useLanguage";
import { useUiLanguage } from "../components/hooks/useUiLanguage";
import { HELPER_LANGUAGES, BACK_LABELS } from "../lib/uiStrings";
import { getOnboardingText } from "../lib/onboardingText";

// Confirmed greetings only — Tulu and Kodava intentionally show language name until confirmed by a fluent speaker.
const GREETINGS = {
  English: "Hello",
  Kannada: "ನಮಸ್ಕಾರ",
  Tamil: "வணக்கம்",
  Telugu: "నమస్కారం",
  Hindi: "नमस्ते",
  Malayalam: "നമസ്കാരം",
};

export default function Onboarding() {
  const navigate = useNavigate();
  const savePrefs = useMutation(api.preferences.saveOnboarding);
  const { setLanguage } = useLanguage();
  const { uiLanguage, setUiLanguage } = useUiLanguage();
  const userId = localStorage.getItem("userId");

  const [step, setStep] = useState(1); // 1 = known/helping language, 2 = target learning language
  const [chosenUi, setChosenUi] = useState(uiLanguage || "");
  const [chosenLearn, setChosenLearn] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  const t = getOnboardingText(chosenUi || "English");
  const activeGreeting =
    step === 1
      ? GREETINGS[chosenUi] || "Hello"
      : GREETINGS[chosenLearn] || chosenLearn || GREETINGS[chosenUi] || "Hello";

  const learningOptions = SOUTH_INDIAN_LANGUAGES.filter(
    (l) => l.label !== chosenUi
  );

  const handleFinish = async () => {
    if (!chosenUi || !chosenLearn || saving) return;
    setSaving(true);
    setSaveError("");
    try {
      await savePrefs({
        userId,
        preferences: JSON.stringify({
          uiLanguage: chosenUi,
          selectedLanguage: chosenLearn,
        }),
      });
      setUiLanguage(chosenUi);
      setLanguage(chosenLearn);
      navigate("/dashboard");
    } catch (err) {
      console.error("[Onboarding] Failed to save preferences:", err);
      setSaveError("Could not save your language preferences. Please check your connection and try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "24px 16px",
      }}
    >
      <div
        className="glass-panel"
        style={{
          width: "100%",
          maxWidth: 580,
          padding: "32px 28px",
        }}
      >
        {/* Dynamic greeting that updates live when tapping any tile */}
        <div style={{ textAlign: "center", marginBottom: 24 }}>
          <p
            style={{
              margin: 0,
              fontSize: "clamp(32px, 6vw, 46px)",
              fontWeight: 800,
              lineHeight: 1.35,
              color: "var(--accent)",
              letterSpacing: "-0.5px",
            }}
          >
            {activeGreeting}
          </p>
          <p style={{ margin: "6px 0 0", fontSize: 12, fontWeight: 700, color: "var(--text-muted)", letterSpacing: "0.08em", textTransform: "uppercase" }}>
            {step} / 2
          </p>
        </div>

        {/* Step progress bar */}
        <div style={{ height: 5, background: "var(--border-subtle)", borderRadius: 99, overflow: "hidden", marginBottom: 24 }}>
          <div
            style={{
              height: "100%",
              width: step === 1 ? "50%" : "100%",
              background: "var(--accent)",
              borderRadius: 99,
              transition: "width 0.3s ease",
            }}
          />
        </div>

        <h1 style={{ fontSize: 22, fontWeight: 800, color: "var(--text-primary)", margin: "0 0 18px", lineHeight: 1.35 }}>
          {step === 1 ? t.known : t.learn}
        </h1>

        {step === 1 ? (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 12 }}>
            {HELPER_LANGUAGES.map((lang) => {
              const selected = chosenUi === lang.label;
              const greeting = GREETINGS[lang.label];
              return (
                <button
                  key={lang.code}
                  type="button"
                  onClick={() => {
                    setChosenUi(lang.label);
                    if (chosenLearn === lang.label) setChosenLearn("");
                  }}
                  className={`glass-tile ${selected ? "glass-tile-selected" : ""}`}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                    <div>
                      <div style={{ fontSize: 19, fontWeight: 800, lineHeight: 1.35 }}>
                        {greeting || lang.label}
                      </div>
                      <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
                        {lang.script === lang.label ? lang.label : `${lang.script} · ${lang.label}`}
                      </div>
                    </div>
                    {selected && <Check size={18} color="var(--accent)" />}
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 12 }}>
            {learningOptions.map((lang) => {
              const selected = chosenLearn === lang.label;
              const greeting = GREETINGS[lang.label];
              const localizedName = getLocalizedLanguageName(lang.label, chosenUi || uiLanguage);
              return (
                <button
                  key={lang.code}
                  type="button"
                  onClick={() => setChosenLearn(lang.label)}
                  className={`glass-tile ${selected ? "glass-tile-selected" : ""}`}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                    <div>
                      <div style={{ fontSize: 19, fontWeight: 800, lineHeight: 1.35, color: selected ? "var(--accent)" : "var(--text-primary)" }}>
                        {localizedName}
                      </div>
                      <div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 2, lineHeight: 1.4 }}>
                        {lang.script}{greeting ? ` · ${greeting}` : ""}
                      </div>
                    </div>
                    {selected && <Check size={18} color="var(--accent)" />}
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {saveError && (
          <div
            role="alert"
            style={{
              marginTop: 18,
              padding: "12px 14px",
              borderRadius: 14,
              background: "rgba(239, 68, 68, 0.12)",
              border: "1px solid rgba(239, 68, 68, 0.3)",
              color: "#ef4444",
              fontSize: 13,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
            }}
          >
            <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <AlertCircle size={16} />
              {saveError}
            </span>
            <button
              type="button"
              onClick={handleFinish}
              style={{
                padding: "6px 12px",
                borderRadius: 10,
                border: "1px solid rgba(239, 68, 68, 0.4)",
                background: "transparent",
                color: "#ef4444",
                fontWeight: 700,
                fontSize: 12,
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
              }}
            >
              <RotateCcw size={13} /> Retry
            </button>
          </div>
        )}

        <div style={{ display: "flex", gap: 10, marginTop: 24 }}>
          {step === 2 && (
            <button
              type="button"
              onClick={() => {
                setSaveError("");
                setStep(1);
              }}
              className="glass-pill"
              style={{
                padding: "14px 20px",
                color: "var(--text-primary)",
                fontWeight: 700,
                fontSize: 14,
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
              }}
            >
              <ArrowLeft size={16} /> {BACK_LABELS[chosenUi || uiLanguage] || BACK_LABELS.English}
            </button>
          )}
          <button
            type="button"
            disabled={step === 1 ? !chosenUi : !chosenLearn || saving}
            onClick={() => {
              if (step === 1) setStep(2);
              else handleFinish();
            }}
            style={{
              flex: 1,
              padding: "14px 20px",
              borderRadius: 16,
              border: (step === 1 ? !chosenUi : !chosenLearn || saving)
                ? "1px solid var(--glass-border)"
                : "none",
              background: (step === 1 ? !chosenUi : !chosenLearn || saving)
                ? "var(--glass-surface-bg)"
                : "var(--accent)",
              color: (step === 1 ? !chosenUi : !chosenLearn || saving)
                ? "var(--text-primary)"
                : "#052e16",
              fontSize: 15,
              fontWeight: 800,
              cursor: (step === 1 ? !chosenUi : !chosenLearn || saving) ? "not-allowed" : "pointer",
              opacity: 1,
              transition: "background 0.2s ease, color 0.2s ease, border-color 0.2s ease",
            }}
          >
            {saving ? "Saving…" : t.next}
          </button>
        </div>
      </div>
    </div>
  );
}
