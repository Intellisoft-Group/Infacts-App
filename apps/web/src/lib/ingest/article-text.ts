import { safeFetch } from "../safe-fetch";
import { hasNativeScript, isMostlyLatin } from "./language-match";
import { decodeHtmlEntities, scrubSourceText, stripLeadMetadata } from "./summary";

const FETCH_UA =
  "Mozilla/5.0 (compatible; InfactsBot/1.0; +https://desk.infacts.net) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

function acceptLanguage(lang: string) {
  if (lang === "te") return "te,en;q=0.8";
  if (lang === "hi") return "hi,en;q=0.8";
  return "en,hi;q=0.8";
}

function looksLikeBoilerplate(text: string) {
  return /^(also read|read more|share|follow us|subscribe|advertisement|sponsored|click here|related|మరిన్ని|ఇంకా చదవండి|और पढ़ें|மேலும்)/i.test(
    text.trim(),
  );
}

/** English dateline / place lead on Indic pages (e.g. "Vijayawada: …", "Ongole — …"). */
function looksLikeLatinDateline(text: string) {
  const t = text.trim();
  if (t.length < 8 || t.length > 220) return false;
  if (!/^[A-Za-z]/.test(t)) return false;
  if (/^[A-Za-z][A-Za-z.'\-\s]{2,40}\s*[:\-–—]/.test(t)) return true;
  if (/^[A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,3}\b/.test(t) && t.split(/\s+/).length <= 18) {
    return true;
  }
  return false;
}

/** Drop chrome / chrome-like blocks before paragraph extract. */
export function stripPageChrome(html: string) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<nav\b[\s\S]*?<\/nav>/gi, " ")
    .replace(/<footer\b[\s\S]*?<\/footer>/gi, " ")
    .replace(/<header\b[\s\S]*?<\/header>/gi, " ")
    .replace(/<aside\b[\s\S]*?<\/aside>/gi, " ")
    .replace(/<(?:div|section|ul|ol)\b[^>]*class=["'][^"']*\b(?:menu|nav|navbar|breadcrumb|breadcrumbs|tags|tag-list|related|related-posts|share|social|social-share|sidebar|widget)\b[^"']*["'][^>]*>[\s\S]*?<\/(?:div|section|ul|ol)>/gi, " ");
}

/**
 * Prefer main article region: <article>, [itemprop=articleBody], then whole page.
 */
export function extractMainHtml(html: string): string {
  const chromeFree = stripPageChrome(html);
  const article =
    chromeFree.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i)?.[1] ||
    chromeFree.match(/<[^>]+itemprop=["']articleBody["'][^>]*>([\s\S]*?)<\/[^>]+>/i)?.[1] ||
    chromeFree.match(
      /<(?:div|section)\b[^>]*class=["'][^"']*\b(?:article-body|entry-content|post-content|story-content|td-post-content)\b[^"']*["'][^>]*>([\s\S]*?)<\/(?:div|section)>/i,
    )?.[1] ||
    "";
  return article.trim() || chromeFree;
}

function collectParagraphs(html: string, language: string): string[] {
  const lang = (language || "en").toLowerCase();
  const main = extractMainHtml(html);
  const paragraphs: string[] = [];
  const pTags = [...main.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)];
  for (const m of pTags) {
    const text = scrubSourceText(decodeHtmlEntities(m[1] || ""));
    if (text.length < 40) continue;
    if (looksLikeBoilerplate(text)) continue;
    if (lang === "te" || lang === "hi") {
      if (!hasNativeScript(text, lang) && isMostlyLatin(text) && !looksLikeLatinDateline(text)) {
        continue;
      }
    }
    paragraphs.push(text);
  }
  if (!paragraphs.length) {
    const cleaned = scrubSourceText(main);
    for (const chunk of cleaned.split(/\n+/)) {
      const text = chunk.trim();
      if (text.length < 40 || looksLikeBoilerplate(text)) continue;
      paragraphs.push(text);
    }
  }
  return paragraphs;
}

/**
 * First real article paragraph from the HTML page (skips nav/ads fluff).
 * For te/hi, prefers a paragraph in that script.
 */
export function firstParagraphFromHtml(html: string, language: string): string | null {
  const lang = (language || "en").toLowerCase();
  const paragraphs = collectParagraphs(html, language);
  if (!paragraphs.length) return null;
  if (lang === "te" || lang === "hi") {
    const native = paragraphs.find((p) => hasNativeScript(p, lang) && !isMostlyLatin(p));
    return native || null;
  }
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
  const raw = Number(process.env.SARVAM_SOURCE_CHAR_CAP || 1400);
  if (!Number.isFinite(raw) || raw <= 0) return 1400;
  return Math.min(8000, Math.floor(raw));
}

/** Join early article paragraphs (up to [cap] chars). */
export function placeTextFromHtml(
  html: string,
  language: string,
  cap = PLACE_TEXT_CAP,
): string | null {
  const paragraphs = collectParagraphs(html, language);
  if (!paragraphs.length) return null;
  const joined: string[] = [];
  for (const p of paragraphs) {
    joined.push(p);
    if (joined.join("\n").length >= cap) break;
  }
  const out = joined.join("\n").slice(0, cap);
  return out.length >= 40 ? out : null;
}

function pageTitleFromHtml(html: string): string | null {
  const ogTitle =
    html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
    html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i)?.[1] ||
    "";
  const h1 = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1] || "";
  const titleTag = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "";
  const raw = scrubSourceText(decodeHtmlEntities(ogTitle || h1 || titleTag));
  const cleaned = stripLeadMetadata(raw);
  return cleaned || null;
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

    const title = pageTitleFromHtml(html);
    const firstParagraph = firstParagraphFromHtml(html, lang);
    const placeText = placeTextFromHtml(html, lang) || firstParagraph;
    const summarizeText =
      placeTextFromHtml(html, lang, summarizeTextCap()) || placeText || firstParagraph;
    return { title, firstParagraph, placeText, summarizeText };
  } catch {
    return empty;
  }
}
