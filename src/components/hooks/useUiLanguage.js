import { createContext, createElement, useContext, useState } from "react";

const LS_KEY = "uiLanguage";

const UiLanguageContext = createContext({
  uiLanguage: "English",
  setUiLanguage: () => {},
});

/**
 * Returns the learner's preferred known/helper language (e.g. "English", "Kannada").
 * Defaults to "English" when not yet chosen during onboarding.
 */
export function getUiLanguage() {
  if (typeof window === "undefined") return "English";
  return localStorage.getItem(LS_KEY) || "English";
}

/**
 * App-wide provider so switching the helper language updates every mounted
 * component immediately without requiring a page reload.
 */
export function UiLanguageProvider({ children }) {
  const [uiLanguage, setUiLanguageState] = useState(getUiLanguage);

  const setUiLanguage = (lang) => {
    const clean = lang || "English";
    if (typeof window !== "undefined") {
      localStorage.setItem(LS_KEY, clean);
    }
    setUiLanguageState(clean);
  };

  return createElement(
    UiLanguageContext.Provider,
    { value: { uiLanguage, setUiLanguage } },
    children
  );
}

export function useUiLanguage() {
  return useContext(UiLanguageContext);
}
