import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { dictionaries, format, I18nContext, LANGUAGES, type I18nValue, type Language, type TranslateFn } from "./i18n-context";

const STORAGE_KEY = "editora.language";

function initialLanguage(): Language {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && (LANGUAGES as readonly string[]).includes(saved)) return saved as Language;
  } catch {
    // localStorage yopiq bo'lishi mumkin (masalan, maxfiy rejim) — standart tilga qaytamiz
  }
  return "uz";
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<Language>(initialLanguage);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const setLanguage = useCallback((next: Language) => {
    setLanguageState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // saqlab bo'lmasa ham, til shu sessiyada almashadi
    }
  }, []);

  const t = useCallback<TranslateFn>((key, vars) => format(dictionaries[language][key] ?? key, vars), [language]);

  const value = useMemo<I18nValue>(() => ({ language, setLanguage, t }), [language, setLanguage, t]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}
