import { createContext, useContext } from "react";
import { en } from "./en";
import { kk } from "./kk";
import { ky } from "./ky";
import { ru } from "./ru";
import { uz, type TranslationKey } from "./uz";

export type Language = "uz" | "en" | "ru" | "kk" | "ky";
export const LANGUAGES: readonly Language[] = ["uz", "en", "ru", "kk", "ky"];
export const dictionaries: Record<Language, Record<TranslationKey, string>> = { uz, en, ru, kk, ky };

export type TranslateFn = (key: TranslationKey, vars?: Record<string, string | number>) => string;

export type I18nValue = {
  language: Language;
  setLanguage: (language: Language) => void;
  t: TranslateFn;
};

export const I18nContext = createContext<I18nValue | null>(null);

/** Matnlarni joriy tilda olish: const { t } = useI18n(); t("nav.home") */
export function useI18n(): I18nValue {
  const value = useContext(I18nContext);
  if (!value) throw new Error("useI18n() I18nProvider ichida ishlatilishi kerak");
  return value;
}

/** "{n} ta fayl" kabi matnlardagi o'zgaruvchilarni qiymat bilan almashtiradi. */
export function format(template: string, vars?: Record<string, string | number>): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => (name in vars ? String(vars[name]) : match));
}
