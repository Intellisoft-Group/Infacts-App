/**
 * Keep language-native RSS clean: te/hi/ta/kn feeds must use that script.
 * OneIndia often puts English meta descriptions on Telugu/Hindi/Tamil feeds —
 * those blurbs must not become the Infacts card body.
 */

const INDIC_CODES = new Set(["te", "hi", "ta", "kn"]);

export function hasNativeScript(text: string, lang: string) {
  const code = (lang || "").toLowerCase();
  if (code === "te") return /[\u0C00-\u0C7F]/.test(text);
  if (code === "hi") return /[\u0900-\u097F]/.test(text);
  if (code === "ta") return /[\u0B80-\u0BFF]/.test(text);
  if (code === "kn") return /[\u0C80-\u0CFF]/.test(text);
  return false;
}

function letterChars(text: string) {
  return text.replace(/[^\p{L}]/gu, "");
}

/** True when the text is overwhelmingly Latin letters (typical English meta/RSS). */
export function isMostlyLatin(text: string) {
  const letters = letterChars(text);
  if (!letters.length) return false;
  const latin = (letters.match(/\p{Script=Latin}/gu) || []).length;
  return latin / letters.length >= 0.75;
}

/** Prefer the candidate that actually uses the feed language script. */
export function pickNativeText(lang: string, candidates: Array<string | null | undefined>) {
  const code = (lang || "en").toLowerCase();
  const cleaned = candidates.map((c) => (c || "").replace(/\s+/g, " ").trim()).filter((c) => c.length >= 8);
  if (code === "en") return cleaned[0] || "";
  const native = cleaned.filter((c) => hasNativeScript(c, code));
  if (native.length) {
    native.sort((a, b) => b.length - a.length);
    return native[0]!;
  }
  return "";
}

/**
 * Card body must be native — Telugu title + English meta body is NOT enough.
 * Title alone can pass ingest; process must still validate the body.
 */
export function isNativeCard(lang: string, headline: string, body: string) {
  const code = (lang || "en").toLowerCase();
  if (code === "en") return true;
  if (INDIC_CODES.has(code)) {
    const b = (body || "").trim();
    const h = (headline || "").trim();
    if (b.length >= 12) return hasNativeScript(b, code) && !isMostlyLatin(b);
    return hasNativeScript(h, code) && !isMostlyLatin(h);
  }
  return !isMostlyLatin(`${headline} ${body}`);
}

/** True when title/body looks compatible with the feed's language code. */
export function matchesFeedLanguage(lang: string, title: string, body?: string | null) {
  const code = (lang || "en").toLowerCase();
  if (code === "en") return true;
  if (INDIC_CODES.has(code)) {
    if (body && body.trim().length >= 12) return hasNativeScript(body, code);
    return hasNativeScript(title || "", code);
  }
  return !isMostlyLatin(`${title || ""} ${body || ""}`);
}
