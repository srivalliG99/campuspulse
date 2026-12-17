import React, { createContext, useCallback, useContext, useState } from 'react';
import { LANGUAGE_OPTIONS, TRANSLATIONS } from '../utils/translations';

const STORAGE_KEY = 'campuspulse_lang';
const LanguageContext = createContext(null);

export function LanguageProvider({ children }) {
  const [language, setLanguageState] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved && TRANSLATIONS[saved]) return saved;
    } catch {
      // ignore storage restrictions
    }
    return 'en';
  });

  const setLanguage = useCallback((langCode) => {
    const valid = TRANSLATIONS[langCode] ? langCode : 'en';
    setLanguageState(valid);
    try {
      localStorage.setItem(STORAGE_KEY, valid);
    } catch {
      // ignore storage restrictions
    }
  }, []);

  const t = useCallback(
    (key, fallback) => {
      const activeDict = TRANSLATIONS[language] || TRANSLATIONS.en;
      if (Object.prototype.hasOwnProperty.call(activeDict, key)) {
        return activeDict[key];
      }
      if (Object.prototype.hasOwnProperty.call(TRANSLATIONS.en, key)) {
        return TRANSLATIONS.en[key];
      }
      return fallback !== undefined ? fallback : key;
    },
    [language]
  );

  return (
    <LanguageContext.Provider
      value={{
        language,
        setLanguage,
        languages: LANGUAGE_OPTIONS,
        t,
      }}
    >
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    return {
      language: 'en',
      setLanguage: () => {},
      languages: LANGUAGE_OPTIONS,
      t: (key, fallback) => TRANSLATIONS.en[key] ?? fallback ?? key,
    };
  }
  return ctx;
}
