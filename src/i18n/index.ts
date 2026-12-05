import ar from "../locales/ar.json";
import de from "../locales/de.json";
import en from "../locales/en.json";
import es from "../locales/es.json";
import fr from "../locales/fr.json";
import hi from "../locales/hi.json";
import id from "../locales/id.json";
import it from "../locales/it.json";
import ja from "../locales/ja.json";
import ko from "../locales/ko.json";
import pl from "../locales/pl.json";
import ptBR from "../locales/pt-BR.json";
import tr from "../locales/tr.json";
import vi from "../locales/vi.json";
import zhHans from "../locales/zh-Hans.json";

/** Same 15 codes and picker order as Word Master (`js/i18n.js` LANGS). */
export const LANGS: { code: string; name: string }[] = [
  { code: "en", name: "English" },
  { code: "ko", name: "한국어" },
  { code: "zh-Hans", name: "简体中文" },
  { code: "ja", name: "日本語" },
  { code: "es", name: "Español" },
  { code: "hi", name: "हिन्दी" },
  { code: "de", name: "Deutsch" },
  { code: "vi", name: "Tiếng Việt" },
  { code: "pt-BR", name: "Português (BR)" },
  { code: "id", name: "Bahasa Indonesia" },
  { code: "fr", name: "Français" },
  { code: "ar", name: "العربية" },
  { code: "tr", name: "Türkçe" },
  { code: "it", name: "Italiano" },
  { code: "pl", name: "Polski" },
];

interface LocaleFile {
  strings: Record<string, string>;
  needs_translation: string[];
}

const FILES: Record<string, LocaleFile> = {
  en: en as LocaleFile,
  ko: ko as LocaleFile,
  "zh-Hans": zhHans as LocaleFile,
  ja: ja as LocaleFile,
  es: es as LocaleFile,
  hi: hi as LocaleFile,
  de: de as LocaleFile,
  vi: vi as LocaleFile,
  "pt-BR": ptBR as LocaleFile,
  id: id as LocaleFile,
  fr: fr as LocaleFile,
  ar: ar as LocaleFile,
  tr: tr as LocaleFile,
  it: it as LocaleFile,
  pl: pl as LocaleFile,
};

let current = "en";
const listeners = new Set<() => void>();

export function normLocale(code: string | undefined | null): string {
  const c = String(code || "");
  if (c === "zh" || c === "zh-CN" || c === "zh-cn" || c === "zh-Hans-CN") return "zh-Hans";
  if (c === "pt" || c === "pt-br" || c === "pt_BR") return "pt-BR";
  return FILES[c] ? c : "en";
}

export function getLocale(): string {
  return current;
}

export function setLocale(code: string): string {
  current = normLocale(code);
  const html = document.documentElement;
  html.lang = current === "zh-Hans" ? "zh-CN" : current;
  html.dir = current === "ar" ? "rtl" : "ltr";
  for (const fn of listeners) fn();
  return current;
}

export function onLocale(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** English fallback when a string is missing or flagged as needing translation. */
export function t(key: string, vars?: Record<string, string | number>): string {
  const file = FILES[current] || FILES.en;
  const flagged = file.needs_translation || [];
  const own = !flagged.includes(key) ? file.strings[key] : "";
  let s = own || FILES.en.strings[key] || key;
  if (vars) {
    for (const name of Object.keys(vars)) s = s.split("{" + name + "}").join(String(vars[name]));
  }
  return s;
}

export function fillLanguageSelect(sel: HTMLSelectElement): void {
  sel.replaceChildren();
  for (const lang of LANGS) {
    const opt = document.createElement("option");
    opt.value = lang.code;
    opt.textContent = lang.name;
    sel.appendChild(opt);
  }
  sel.value = current;
}

export function localeFile(code: string): LocaleFile {
  return FILES[normLocale(code)] || FILES.en;
}
