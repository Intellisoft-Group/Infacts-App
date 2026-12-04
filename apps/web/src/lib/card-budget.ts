import { wordCount } from "./api";

/** Soft whitespace-word ceiling (spaces not counted). Graphemes are the hard rule. */
export const MAX_CARD_WORDS = 70;
/**
 * Combined headline + space + body — sized for 7 body lines with complete
 * who/what/outcome meaning (Indic-safe on Flutter ~326px; not as tight as 300).
 */
export const MAX_CARD_GRAPHEMES = 340;
/** Soft aim band for prompts (fill toward this; never pad after truncate). */
export const CARD_TARGET_GRAPHEMES_MIN = 300;
export const CARD_TARGET_GRAPHEMES_AIM = 320;
/** Soft headline max (~2–3 Indic lines at 18/24 on Flutter width). */
export const MAX_HEAD_GRAPHEMES = 85;

/** Trailing joiners/punct stripped before appending ellipsis (all languages). */
const TRAIL_PUNCT = /[,:;.\-–—|।॥۔。！？!?…]+$/u;

let _segmenter: Intl.Segmenter | null | undefined;

function graphemeSegmenter(): Intl.Segmenter | null {
  if (_segmenter !== undefined) return _segmenter;
  try {
    _segmenter = typeof Intl !== "undefined" && "Segmenter" in Intl
      ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
      : null;
  } catch {
    _segmenter = null;
  }
  return _segmenter;
}

function wordsOf(text: string) {
  return text.trim().split(/\s+/).filter(Boolean);
}

/** User-perceived character length (grapheme clusters). */
export function graphemeLength(text: string): number {
  const s = text.replace(/\s+/g, " ").trim();
  if (!s) return 0;
  const seg = graphemeSegmenter();
  if (seg) return [...seg.segment(s)].length;
  return [...s].length;
}

/** Combined headline + single space + body grapheme length. */
export function combinedGraphemeLength(headline: string, body: string): number {
  const h = headline.trim();
  const b = body.trim();
  if (!h && !b) return 0;
  if (!h) return graphemeLength(b);
  if (!b) return graphemeLength(h);
  return graphemeLength(`${h} ${b}`);
}

function graphemesOf(text: string): string[] {
  const s = text.replace(/\s+/g, " ").trim();
  if (!s) return [];
  const seg = graphemeSegmenter();
  if (seg) return [...seg.segment(s)].map((x) => x.segment);
  return [...s];
}

function trimWords(text: string, limit: number, ellipsis = false) {
  const w = wordsOf(text);
  if (w.length <= limit) return text.trim();
  if (limit <= 0) return "";
  const joined = w.slice(0, limit).join(" ").replace(TRAIL_PUNCT, "");
  // Card body: never append "…" — cut cleanly at the word budget.
  if (ellipsis) return joined;
  return `${joined}.`;
}

/** Sentence-ending punct indices (Latin / Indic / Arabic / CJK). */
function sentenceEndIndices(text: string): number[] {
  const re = /[.!?।॥۔。！？]/gu;
  const ends: number[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) ends.push(m.index);
  return ends;
}

/** Last sentence-ending punct index in text. */
function lastSentenceEndIndex(text: string): number {
  const ends = sentenceEndIndices(text);
  return ends.length ? ends[ends.length - 1]! : -1;
}

/** Include closing quotes/brackets after a sentence stop. */
function extendPastClosing(text: string, stopIndex: number): number {
  let end = stopIndex + 1;
  while (end < text.length && /["'”’»)\]\}]/.test(text[end]!)) end += 1;
  return end;
}

/** Keep text through the first sentence-ending stop; else the whole string. */
export function firstSentence(text: string): string {
  const s = text.replace(/\s+/g, " ").trim();
  if (!s) return s;
  const ends = sentenceEndIndices(s);
  if (!ends.length) return s;
  return s.slice(0, extendPastClosing(s, ends[0]!)).trim();
}

function endsWithSentenceStop(text: string): boolean {
  return /[.!?।॥۔。！？]["'”’»)\]\}]*$/u.test(text.trim());
}

/** Drop trailing graphemes from body until headline+body ≤ maxGraphemes. */
function trimBodyByGraphemes(headline: string, body: string, maxGraphemes: number) {
  const b = body.trim();
  const head = headline.trim();
  if (combinedGraphemeLength(head, b) <= maxGraphemes) return b;
  const budget = Math.max(0, maxGraphemes - graphemeLength(head) - (head && b ? 1 : 0));
  if (budget <= 0) return "";
  const chars = graphemesOf(b);
  if (chars.length <= budget) return b;
  let cut = chars.slice(0, budget).join("").trim();
  // Prefer a complete sentence inside the budget so outcome is not half-cut.
  const sentAt = lastSentenceEndIndex(cut);
  if (sentAt >= Math.floor(budget * 0.45)) {
    cut = cut.slice(0, sentAt + 1).trim();
  } else {
    const sp = cut.lastIndexOf(" ");
    if (sp >= Math.floor(budget * 0.55)) cut = cut.slice(0, sp).trim();
    cut = cut.replace(TRAIL_PUNCT, "").trim();
  }
  // Never append "…" — cards should not look mid-sentence truncated.
  return cut;
}

/** Soft headline grapheme cap (~3 lines at card type). */
function trimHeadlineByGraphemes(headline: string, maxHeadGraphemes: number) {
  const h = headline.trim();
  if (graphemeLength(h) <= maxHeadGraphemes) return h;
  const chars = graphemesOf(h);
  let cut = chars.slice(0, maxHeadGraphemes).join("").trim();
  const sp = cut.lastIndexOf(" ");
  if (sp >= Math.floor(maxHeadGraphemes * 0.5)) cut = cut.slice(0, sp).trim();
  return cut.replace(TRAIL_PUNCT, "");
}

/**
 * Keep only complete sentences (max 2). Drop an incomplete trailing clause
 * and drop a second sentence if it does not finish inside the trimmed text.
 */
export function tidyTruncatedBody(body: string): string {
  const raw = body.trim();
  if (!raw) return raw;
  let core = raw.replace(/…+$/u, "").replace(/\.{3,}$/u, "").trim();
  if (!core) return "";

  if (!endsWithSentenceStop(core)) {
    const last = lastSentenceEndIndex(core);
    if (last >= 0) core = core.slice(0, extendPastClosing(core, last)).trim();
  }

  const ends = sentenceEndIndices(core);
  if (ends.length === 0) return core;
  // At most two complete sentences; anything after the 2nd stop is dropped.
  const keepThrough = ends[Math.min(ends.length, 2) - 1]!;
  return core.slice(0, extendPastClosing(core, keepThrough)).trim();
}

/**
 * Fit a card edition for storage / API / display:
 * 1) soft whitespace-word ceiling
 * 2) hard combined graphemes ≤ maxGraphemes (headline then body)
 * 3) tidy sentence end, then grapheme trim again so tidy cannot overflow
 */
export function fitCardEdition(
  headline: string,
  body: string,
  opts?: { maxWords?: number; maxGraphemes?: number }
): { headline: string; body: string } {
  const maxWords = opts?.maxWords ?? MAX_CARD_WORDS;
  const maxGraphemes = opts?.maxGraphemes ?? MAX_CARD_GRAPHEMES;
  // Headline: first full stop only (second sentence makes cards look incomplete).
  let h = firstSentence(headline.trim().replace(/\s+/g, " "));
  let b = body.trim().replace(/\s+/g, " ");

  const maxHeadWords = Math.min(14, Math.max(4, Math.floor(maxWords * 0.25)));
  if (wordsOf(h).length > maxHeadWords) h = trimWords(h, maxHeadWords).replace(/\.$/, "");

  const bodyBudget = Math.max(0, maxWords - wordsOf(h).length);
  if (wordsOf(b).length > bodyBudget) b = trimWords(b, bodyBudget, true);

  while (wordCount(h) + wordCount(b) > maxWords && wordsOf(b).length > 0) {
    b = trimWords(b, wordsOf(b).length - 1, true);
  }
  while (wordCount(h) + wordCount(b) > maxWords && wordsOf(h).length > 4) {
    h = trimWords(h, wordsOf(h).length - 1).replace(/\.$/, "");
  }

  // Headline soft grapheme cap (~3 lines); leave room for body.
  const maxHeadGraphemes = Math.min(
    MAX_HEAD_GRAPHEMES,
    Math.max(40, Math.floor(maxGraphemes * 0.4)),
  );
  h = trimHeadlineByGraphemes(h, maxHeadGraphemes);
  h = firstSentence(h);

  b = trimBodyByGraphemes(h, b, maxGraphemes);
  b = tidyTruncatedBody(b);
  // Tidy may leave more room — hard clamp again, then re-polish.
  b = trimBodyByGraphemes(h, b, maxGraphemes);
  b = tidyTruncatedBody(b);
  // Never leave a trailing ellipsis on card body.
  b = b.replace(/…+$/u, "").replace(/\.{3,}$/u, "").trim();

  // If headline alone exceeds budget, chop further.
  while (combinedGraphemeLength(h, b) > maxGraphemes && wordsOf(h).length > 3) {
    h = trimWords(h, wordsOf(h).length - 1).replace(/\.$/, "");
    b = trimBodyByGraphemes(h, b, maxGraphemes);
    b = tidyTruncatedBody(b);
  }

  return { headline: h, body: b };
}

/** Body-only display trim (headline already shown separately). */
export function fitCardBodyDisplay(
  headline: string,
  body: string,
  opts?: { maxWords?: number; maxGraphemes?: number }
) {
  return fitCardEdition(headline, body, opts).body;
}
