import { wordCount } from "./api";

/** Matches `MAX_BODY_WORDS` in stories.ts — headline+body whitespace words. */
export const MAX_CARD_WORDS = 60;
/** Combined headline+body grapheme cap so Indic cards stay visually short. */
export const MAX_CARD_GRAPHEMES = 320;

/** Trailing joiners/punct stripped before appending ellipsis (all languages). */
const TRAIL_PUNCT = /[,:;.\-–—|।॥۔。！？!?…]+$/u;
/** Token ends a sentence (Latin, Indic danda, Arabic, CJK). */
const SENT_END = /[.!?।॥۔。！？](?:["'”’»)\]\}]*)?$/u;

function wordsOf(text: string) {
  return text.trim().split(/\s+/).filter(Boolean);
}

function graphemeLength(text: string) {
  return [...text.replace(/\s+/g, " ").trim()].length;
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
  if (graphemeLength(`${head} ${b}`) <= maxGraphemes) return b;
  const budget = Math.max(0, maxGraphemes - graphemeLength(head) - 1);
  if (budget <= 0) return "";
  const chars = [...b];
  if (chars.length <= budget) return b;
  let cut = chars.slice(0, budget).join("").trim();
  // Prefer cutting on a whitespace boundary when possible.
  const sp = cut.lastIndexOf(" ");
  if (sp >= Math.floor(budget * 0.55)) cut = cut.slice(0, sp).trim();
  return cut ? `${cut.replace(TRAIL_PUNCT, "")}…` : "";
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
    if (SENT_END.test(words[i])) lastSent = i;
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
    return words.slice(0, kept).join(" ");
  }

  // Cutting back would remove too much meaning — keep more words with ….
  return hadEllipsis ? `${words.join(" ")}…` : words.join(" ");
}

/**
 * Fit a card edition for storage / API / display:
 * 1) headline+body ≤ maxWords whitespace words (trim body, then headline)
 * 2) combined graphemes ≤ maxGraphemes (trim body further)
 * 3) prefer a complete sentence when the remaining body stays meaningful
 */
export function fitCardEdition(
  headline: string,
  body: string,
  opts?: { maxWords?: number; maxGraphemes?: number }
): { headline: string; body: string } {
  const maxWords = opts?.maxWords ?? MAX_CARD_WORDS;
  const maxGraphemes = opts?.maxGraphemes ?? MAX_CARD_GRAPHEMES;
  let h = headline.trim();
  let b = body.trim();

  const maxHead = Math.min(12, Math.max(4, Math.floor(maxWords * 0.25)));
  if (wordsOf(h).length > maxHead) h = trimWords(h, maxHead).replace(/\.$/, "");

  const bodyBudget = Math.max(0, maxWords - wordsOf(h).length);
  if (wordsOf(b).length > bodyBudget) b = trimWords(b, bodyBudget, true);

  while (wordCount(h) + wordCount(b) > maxWords && wordsOf(b).length > 0) {
    b = trimWords(b, wordsOf(b).length - 1, true);
  }
  while (wordCount(h) + wordCount(b) > maxWords && wordsOf(h).length > 4) {
    h = trimWords(h, wordsOf(h).length - 1).replace(/\.$/, "");
  }

  b = trimBodyByGraphemes(h, b, maxGraphemes);
  b = tidyTruncatedBody(b);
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
