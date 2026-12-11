import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { en, he, ru } from "./strings";

export const LANGS = [
  { code: "ru", label: "Русский", dir: "ltr" },
  { code: "en", label: "English", dir: "ltr" },
  { code: "he", label: "עברית", dir: "rtl" },
] as const;
export type Lang = (typeof LANGS)[number]["code"];

const KEY = "syncmonth.lang";

function initialLang(): Lang {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === "ru" || saved === "en" || saved === "he") return saved;
  } catch { /* storage unavailable */ }
  const nav = navigator.language.slice(0, 2);
  return nav === "he" || nav === "en" ? nav : "ru";
}

export function applyLang(lang: Lang) {
  const dir = LANGS.find((l) => l.code === lang)?.dir ?? "ltr";
  document.documentElement.lang = lang;
  document.documentElement.dir = dir;
  try { localStorage.setItem(KEY, lang); } catch { /* ignore */ }
  void i18n.changeLanguage(lang);
}

/** Intl locale for numbers and dates; he-IL keeps the "₪ after" app convention via money(). */
export const intlLocale = (lang: string) => (lang === "he" ? "he-IL" : lang === "en" ? "en-IL" : "ru-RU");

void i18n.use(initReactI18next).init({
  resources: { ru: { t: ru }, en: { t: en }, he: { t: he } },
  defaultNS: "t",
  lng: initialLang(),
  fallbackLng: "en",
  interpolation: { escapeValue: false },
});
applyLang(i18n.language as Lang);

export default i18n;
