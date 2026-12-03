import { wordCount } from "./api";

/** Soft whitespace-word ceiling (spaces not counted). Graphemes are the hard rule. */
export const MAX_CARD_WORDS = 80;
/** Combined headline + space + body — hard cap sized to 3-line head + ~6 body lines. */
export const MAX_CARD_GRAPHEMES = 380;
/** Soft aim band for prompts (fill toward this; never pad after truncate). */
export const CARD_TARGET_GRAPHEMES_MIN = 340;
export const CARD_TARGET_GRAPHEMES_AIM = 360;
/** Soft headline max (~3 lines at 18/24). */
export const MAX_HEAD_GRAPHEMES = 110;

/** Trailing joiners/punct stripped before appending ellipsis (all languages). */
const TRAIL_PUNCT = /[,:;.\-–—|।॥۔。！？!?…]+$/u;
/** Token ends a sentence (Latin, Indic danda, Arabic, CJK). */
const SENT_END = /[.!?।॥۔。！？](?:["'”’»)\]\}]*)?$/u;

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
  return ellipsis ? `${joined}…` : `${joined}.`;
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
  // Prefer cutting on a whitespace boundary when possible.
  const sp = cut.lastIndexOf(" ");
  if (sp >= Math.floor(budget * 0.55)) cut = cut.slice(0, sp).trim();
  cut = cut.replace(TRAIL_PUNCT, "").trim();
  if (!cut) return "";
  // Complete sentence → no ellipsis; mid-thought cut keeps ….
  if (SENT_END.test(cut.split(/\s+/).filter(Boolean).pop() || "")) return cut;
  return `${cut}…`;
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
 * Prefer ending on a complete sentence so the card stays understandable.
 * - Drop short orphan tails (1–2 words) after the last stop.
 * - For longer tails, still snap to that sentence when enough of the body
 *   remains (≥8 words and ≥50%); otherwise keep mid-sentence + … so we
 *   don't gut meaning. All languages (Latin / Indic / Arabic / CJK stops).
 */
export function tidyTruncatedBody(body: string, maxOrphanWords = 2): string {
  const raw = body.trim();
  if (!raw) return raw;
  // Work without a trailing ellipsis so we can decide whether to keep one.
  const hadEllipsis = /…+$/u.test(raw) || /\.{3,}$/u.test(raw);
  const core = raw.replace(/…+$/u, "").replace(/\.{3,}$/u, "").trim();
  const words = wordsOf(core);
  if (words.length === 0) return raw;

  let lastSent = -1;
  for (let i = 0; i < words.length; i++) {
    if (SENT_END.test(words[i]!)) lastSent = i;
  }
  if (lastSent < 0) return raw;

  const orphans = words.length - 1 - lastSent;
  if (orphans === 0) return words.join(" ");

  const kept = lastSent + 1;
  const keepRatio = kept / words.length;
  const shortOrphans = orphans <= maxOrphanWords;
  // Enough complete thought left — prefer readable sentence over fragment+…
  const meaningfulCut = kept >= 8 && keepRatio >= 0.5;

  if (shortOrphans || meaningfulCut) {
    // Complete thought — never keep a trailing ellipsis.
    return words.slice(0, kept).join(" ");
  }

  // Mid-sentence only: keep words; ellipsis only if we already had to truncate.
  return hadEllipsis ? `${words.join(" ")}…` : words.join(" ");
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
  let h = headline.trim().replace(/\s+/g, " ");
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

  b = trimBodyByGraphemes(h, b, maxGraphemes);
  b = tidyTruncatedBody(b);
  // Tidy can re-expand — hard clamp again.
  b = trimBodyByGraphemes(h, b, maxGraphemes);
  // Sentence-complete body: strip any leftover ellipsis from an earlier cut.
  if (SENT_END.test(wordsOf(b).pop() || "")) {
    b = b.replace(/…+$/u, "").replace(/\.{3,}$/u, "").trim();
  }

  // If headline alone exceeds budget, chop further.
  while (combinedGraphemeLength(h, b) > maxGraphemes && wordsOf(h).length > 3) {
    h = trimWords(h, wordsOf(h).length - 1).replace(/\.$/, "");
    b = trimBodyByGraphemes(h, b, maxGraphemes);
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
