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

/** Translator file. Empty string means that language still needs a translation. */
export interface UiStringsFile {
  languages: string[];
  strings: Record<string, Record<string, string>>;
}

let table: UiStringsFile = { languages: LANGS.map((lang) => lang.code), strings: {} };
let current = "en";
const listeners = new Set<() => void>();

export async function loadTranslations(url: string): Promise<void> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(url);
  const data = (await res.json()) as UiStringsFile;
  if (!data || typeof data.strings !== "object") throw new Error("translations");
  table = data;
}

export function normLocale(code: string | undefined | null): string {
  const c = String(code || "");
  if (c === "zh" || c === "zh-CN" || c === "zh-cn" || c === "zh-Hans-CN") return "zh-Hans";
  if (c === "pt" || c === "pt-br" || c === "pt_BR") return "pt-BR";
  return LANGS.some((lang) => lang.code === c) ? c : "en";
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

/** Filled translation for the current language, otherwise English. */
export function t(key: string, vars?: Record<string, string | number>): string {
  const row = table.strings[key] || {};
  const own = String(row[current] || "").trim();
  const en = String(row.en || "").trim();
  let s = own || en || key;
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
