import { LANGUAGES } from "./stories";

export const PRODUCT_LANGS = LANGUAGES;

export function normalizeProductLang(code: string | null | undefined, fallback = "en"): string {
  const raw = String(code ?? "").trim().toLowerCase();
  if ((PRODUCT_LANGS as readonly string[]).includes(raw)) return raw;
  return fallback;
}

export function isProductLang(code: string | null | undefined): boolean {
  return (PRODUCT_LANGS as readonly string[]).includes(String(code ?? "").trim().toLowerCase());
}

export function localizedLabel(
  lang: string | null | undefined,
  labels: {
    en?: string | null;
    te?: string | null;
    hi?: string | null;
    ta?: string | null;
    kn?: string | null;
    fallback?: string | null;
  }
): string {
  const code = normalizeProductLang(lang);
  const byCode: Record<string, string | null | undefined> = {
    en: labels.en,
    te: labels.te,
    hi: labels.hi,
    ta: labels.ta,
    kn: labels.kn,
  };
  const pick =
    byCode[code] ||
    labels.en ||
    labels.te ||
    labels.hi ||
    labels.ta ||
    labels.kn ||
    labels.fallback ||
    "";
  return String(pick).trim();
}

export const LANG_DISPLAY: Record<string, string> = {
  en: "English",
  te: "Telugu",
  hi: "Hindi",
  ta: "Tamil",
  kn: "Kannada",
};
