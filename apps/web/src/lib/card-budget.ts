import { wordCount } from "./api";

/** Matches `MAX_BODY_WORDS` in stories.ts — headline+body whitespace words. */
export const MAX_CARD_WORDS = 60;
/** Combined headline+body grapheme cap so Indic cards stay visually short. */
export const MAX_CARD_GRAPHEMES = 320;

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
  const joined = w.slice(0, limit).join(" ").replace(/[,:;.\-–—|]+$/u, "");
  return ellipsis ? `${joined}…` : `${joined}.`;
}

/** Drop trailing graphemes from body until headline+body ≤ maxGraphemes. */
function trimBodyByGraphemes(headline: string, body: string, maxGraphemes: number) {
  let b = body.trim();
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
  return cut ? `${cut.replace(/[,:;.\-–—|]+$/u, "")}…` : "";
}

/**
 * Fit a card edition for storage / API / display:
 * 1) headline+body ≤ maxWords whitespace words (trim body, then headline)
 * 2) combined graphemes ≤ maxGraphemes (trim body further)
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
