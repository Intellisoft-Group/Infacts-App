import { safeFetch } from "../safe-fetch";
import { hasNativeScript, isMostlyLatin } from "./language-match";
import { scrubSourceText } from "./summary";

const FETCH_UA =
  "Mozilla/5.0 (compatible; InfactsBot/1.0; +https://desk.infacts.net) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

function decodeHtmlEntities(s: string) {
  return s
    .replace(/&zwnj;/gi, "")
    .replace(/&zwj;/gi, "")
    .replace(/&lrm;/gi, "")
    .replace(/&rlm;/gi, "")
    .replace(/&shy;/gi, "")
    .replace(/&#(?:8203|8204|8205|65279);/g, "")
    .replace(/&#x0*200[b-dB-D];/gi, "")
    .replace(/[\u200B-\u200D\uFEFF\u00AD]/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .trim();
}

function acceptLanguage(lang: string) {
  if (lang === "te") return "te,en;q=0.8";
  if (lang === "hi") return "hi,en;q=0.8";
  if (lang === "ta") return "ta,en;q=0.8";
  if (lang === "kn") return "kn,en;q=0.8";
  return "en,hi;q=0.8";
}

function looksLikeBoilerplate(text: string) {
  return /^(also read|read more|share|follow us|subscribe|advertisement|sponsored|click here|related|మరిన్ని|ఇంకా చదవండి|और पढ़ें|மேலும்)/i.test(
    text.trim()
  );
}

/** English dateline / place lead on Indic pages (e.g. "Vijayawada: …", "Ongole — …"). */
function looksLikeLatinDateline(text: string) {
  const t = text.trim();
  if (t.length < 8 || t.length > 220) return false;
  if (!/^[A-Za-z]/.test(t)) return false;
  // "City:" / "City —" / "City -" place leads
  if (/^[A-Za-z][A-Za-z.'\-\s]{2,40}\s*[:\-–—]/.test(t)) return true;
  // Short capitalized place token at start (Town, District)
  if (/^[A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,3}\b/.test(t) && t.split(/\s+/).length <= 18) {
    return true;
  }
  return false;
}

/**
 * First real article paragraph from the HTML page (skips nav/ads fluff).
 * For te/hi/ta, prefers a paragraph in that script.
 */
export function firstParagraphFromHtml(html: string, language: string): string | null {
  const lang = (language || "en").toLowerCase();

  const paragraphs: string[] = [];
  const pTags = [...html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)];
  for (const m of pTags) {
    const text = scrubSourceText(decodeHtmlEntities(m[1] || ""));
    if (text.length < 40) continue;
    if (looksLikeBoilerplate(text)) continue;
    paragraphs.push(text);
  }

  // Fallback: split cleaned article text into paragraph-sized chunks
  if (!paragraphs.length) {
    const cleaned = scrubSourceText(
      html
        .replace(/<script[\s\S]*?<\/script>/gi, " ")
        .replace(/<style[\s\S]*?<\/style>/gi, " ")
        .replace(/<nav[\s\S]*?<\/nav>/gi, " ")
        .replace(/<footer[\s\S]*?<\/footer>/gi, " ")
        .replace(/<header[\s\S]*?<\/header>/gi, " ")
    );
    for (const chunk of cleaned.split(/\n+/)) {
      const text = chunk.trim();
      if (text.length < 40 || looksLikeBoilerplate(text)) continue;
      paragraphs.push(text);
    }
  }

  if (!paragraphs.length) return null;

  if (lang === "te" || lang === "hi" || lang === "ta" || lang === "kn") {
    const native = paragraphs.find((p) => hasNativeScript(p, lang) && !isMostlyLatin(p));
    return native || null;
  }

  // English: first substantial Latin paragraph
  return paragraphs.find((p) => !looksLikeBoilerplate(p)) || paragraphs[0] || null;
}

export type ArticleLead = {
  title: string | null;
  firstParagraph: string | null;
  /** Longer scrubbed body for place matching. */
  placeText: string | null;
  /** Multi-paragraph excerpt for Sarvam summarization (cost-capped). */
  summarizeText: string | null;
};

const PLACE_TEXT_CAP = 8000;

/** Default Sarvam source size; override with SARVAM_SOURCE_CHAR_CAP (max 8000). */
export function summarizeTextCap() {
  const raw = Number(process.env.SARVAM_SOURCE_CHAR_CAP || 5000);
  if (!Number.isFinite(raw) || raw <= 0) return 5000;
  return Math.min(8000, Math.floor(raw));
}

/** Join early article paragraphs (up to [cap] chars). */
export function placeTextFromHtml(
  html: string,
  language: string,
  cap = PLACE_TEXT_CAP,
): string | null {
  const lang = (language || "en").toLowerCase();
  const paragraphs: string[] = [];
  const pTags = [...html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)];
  for (const m of pTags) {
    const text = scrubSourceText(decodeHtmlEntities(m[1] || ""));
    if (text.length < 40) continue;
    if (looksLikeBoilerplate(text)) continue;
    if (lang === "te" || lang === "hi" || lang === "ta" || lang === "kn") {
      if (!hasNativeScript(text, lang) && isMostlyLatin(text) && !looksLikeLatinDateline(text)) {
        continue;
      }
    }
    paragraphs.push(text);
    if (paragraphs.join("\n").length >= cap) break;
  }
  if (!paragraphs.length) {
    const cleaned = scrubSourceText(
      html
        .replace(/<script[\s\S]*?<\/script>/gi, " ")
        .replace(/<style[\s\S]*?<\/style>/gi, " ")
        .replace(/<nav[\s\S]*?<\/nav>/gi, " ")
        .replace(/<footer[\s\S]*?<\/footer>/gi, " ")
        .replace(/<header[\s\S]*?<\/header>/gi, " "),
    ).slice(0, cap);
    return cleaned.length >= 40 ? cleaned : null;
  }
  return paragraphs.join("\n").slice(0, cap);
}

/** Fetch article page → headline + first paragraph + place/summarize text. */
export async function fetchArticleLead(url: string, language: string): Promise<ArticleLead> {
  const lang = (language || "en").toLowerCase();
  const empty: ArticleLead = {
    title: null,
    firstParagraph: null,
    placeText: null,
    summarizeText: null,
  };
  try {
    const res = await safeFetch(url, {
      headers: {
        accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
        "user-agent": FETCH_UA,
        "accept-language": acceptLanguage(lang),
      },
      timeoutMs: 12_000,
    });
    if (!res.ok) return empty;
    const html = (await res.text()).slice(0, 500_000);

    const ogTitle =
      html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
      html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i)?.[1] ||
      "";
    const h1 = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1] || "";
    const title = scrubSourceText(decodeHtmlEntities(ogTitle || h1)) || null;

    const firstParagraph = firstParagraphFromHtml(html, lang);
    const placeText = placeTextFromHtml(html, lang) || firstParagraph;
    const summarizeText =
      placeTextFromHtml(html, lang, summarizeTextCap()) || placeText || firstParagraph;
    return { title, firstParagraph, placeText, summarizeText };
  } catch {
    return empty;
  }
}
