import { useEffect, useState } from "react";
import { getFlaskUrl } from "../lib/flaskConfig";

const memCache = new Map();

/**
 * Transliterates IAST phonetics (or native script) into the learner's preferred
 * helper language script via Flask POST /transliterate, with in-memory caching.
 * Returns empty string when uiLanguage is English or matches target language.
 */
export function useTransliteration({ text, phonetics, sourceLang, uiLanguage }) {
  const [result, setResult] = useState("");

  useEffect(() => {
    const srcLang = (sourceLang || "").toLowerCase();
    const tgtLang = (uiLanguage || "English").toLowerCase();
    const srcText = (phonetics || text || "").trim();
    const useIast = Boolean(phonetics && phonetics.trim());

    if (!srcText || tgtLang === "english" || tgtLang === srcLang) {
      setResult("");
      return;
    }

    const cacheKey = `${tgtLang}:${useIast ? "iast" : srcLang}:${srcText.toLowerCase()}`;
    if (memCache.has(cacheKey)) {
      setResult(memCache.get(cacheKey));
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
        text: useIast ? srcText.toLowerCase() : srcText,
        source_lang: useIast ? "iast" : srcLang,
        target_lang: tgtLang,
      }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data?.transliterated) {
          memCache.set(cacheKey, data.transliterated);
          setResult(data.transliterated);
        }
      })
      .catch(() => {
        if (!cancelled) setResult("");
      });

    return () => {
      cancelled = true;
    };
  }, [text, phonetics, sourceLang, uiLanguage]);

  return result;
}
