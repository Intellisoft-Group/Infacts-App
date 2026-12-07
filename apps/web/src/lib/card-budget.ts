import { wordCount } from "./api";
import { isFalseSentenceDot, stripMixedScriptClutter } from "./ingest/summary";

/** Soft whitespace-word ceiling (spaces not counted). Graphemes are the hard rule. */
export const MAX_CARD_WORDS = 70;
/**
 * Combined headline + space + body — Flutter card layout budget:
 * ~3 headline lines + ~7 body lines (Indic-safe on ~326px). Short/long words vary;
 * graphemes track visible width, not English word counts.
 */
export const MAX_CARD_GRAPHEMES = 360;
/** Soft aim band for prompts (fill toward a full 3+7 card; never pad after truncate). */
export const CARD_TARGET_GRAPHEMES_MIN = 300;
export const CARD_TARGET_GRAPHEMES_AIM = 340;
/** Soft headline max (~3 lines at 18/24 on Flutter width). */
export const MAX_HEAD_GRAPHEMES = 85;
/** UI line model mirrored from reader FeedCard (documentation + prompt parity). */
export const CARD_MAX_HEADLINE_LINES = 3;
export const CARD_MAX_BODY_LINES = 7;

/** Trailing joiners/punct stripped before resealing (all languages). */
const TRAIL_PUNCT = /[,:;.\-–—|।॥۔。！？!?…]+$/u;

/** Strong sentence ends (Latin / Indic / Arabic / CJK). Semicolon is soft (headline only). */
const STRONG_STOP_RE = /[.!?।॥۔。！？]/gu;
const HEADLINE_CUT_STOP_RE = /[.!?;।॥۔。！？]/gu;

/** Outcome / action cues — prefer keeping these sentences when trimming body. */
const OUTCOME_CUE =
  /\b(arrest|arrested|kill|killed|die|died|dead|injur|approv|pass(ed)?|ban(ned)?|win|won|lost|order(ed)?|direct(ed)?|convict|sentence|launch|announc|fire|fired|resign|elect|vote|crash|flood|rescued?|award|fine[sd]?|₹|rs\.?)\b|అరెస్ట్|మరణ|గెలిచ|ఓడిపో|ఆమోద|निधन|गिरफ्तार|जीत|हार/i;

let _segmenter: Intl.Segmenter | null | undefined;

function graphemeSegmenter(): Intl.Segmenter | null {
  if (_segmenter !== undefined) return _segmenter;
  try {
    _segmenter =
      typeof Intl !== "undefined" && "Segmenter" in Intl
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
  if (ellipsis) return joined;
  return joined;
}

function stopIndices(text: string, re: RegExp, decimalSafe = false): number[] {
  const ends: number[] = [];
  const r = new RegExp(re.source, re.flags);
  let m: RegExpExecArray | null;
  while ((m = r.exec(text)) !== null) {
    if (decimalSafe && m[0] === "." && isFalseSentenceDot(text, m.index)) continue;
    ends.push(m.index);
  }
  return ends;
}

function sentenceEndIndices(text: string): number[] {
  return stopIndices(text, STRONG_STOP_RE, true);
}

function headlineCutIndices(text: string): number[] {
  return stopIndices(text, HEADLINE_CUT_STOP_RE, true);
}

function lastSentenceEndIndex(text: string): number {
  const ends = sentenceEndIndices(text);
  return ends.length ? ends[ends.length - 1]! : -1;
}

function extendPastClosing(text: string, stopIndex: number): number {
  let end = stopIndex + 1;
  while (end < text.length && /["'”’»)\]\}]/.test(text[end]!)) end += 1;
  return end;
}

/** Keep text through the first headline cut stop (. ! ? ; Indic); else whole string. */
export function firstSentence(text: string): string {
  const s = text.replace(/\s+/g, " ").trim();
  if (!s) return s;
  const ends = headlineCutIndices(s);
  if (!ends.length) return s;
  return s.slice(0, extendPastClosing(s, ends[0]!)).trim();
}

function endsWithSentenceStop(text: string): boolean {
  return /[.!?।॥۔。！？]["'”’»)\]\}]*$/u.test(text.trim());
}

/** Hindi → । ; English/Telugu (and fallback) → . */
export function defaultCloser(lang?: string | null): "." | "।" {
  return (lang || "").toLowerCase() === "hi" ? "।" : ".";
}

/** Collapse doubles / space-before-punct; strip ellipsis junk. Never split decimals (3.5). */
export function normalizeInternalPunct(text: string): string {
  let t = text.replace(/\s+/g, " ").trim();
  if (!t) return t;
  t = t.replace(/…+/gu, "").replace(/\.{3,}/g, "");
  t = t.replace(/\s+([.!?;,।॥])/gu, "$1");
  // Undo space inserted inside decimals / amounts: "3. 5" → "3.5"
  t = t.replace(/(\d)\.\s+(\d)/g, "$1.$2");
  t = t.replace(/([.।]){2,}/gu, "$1");
  t = t.replace(/([!?]){2,}/gu, "$1");
  t = t.replace(/([.!?।॥])\s*([.!?।॥])/gu, "$1");
  // Space after sentence punct — but not after decimal/abbrev dots.
  t = t.replace(/([.!?।॥;])([^\s"'”’»)\]\}])/gu, (full, punct: string, next: string, offset: number, whole: string) => {
    if (punct === "." && isFalseSentenceDot(whole, offset)) return `${punct}${next}`;
    return `${punct} ${next}`;
  });
  t = t.replace(/(\d)\.\s+(\d)/g, "$1.$2");
  return t.replace(/\s+/g, " ").trim();
}

const TRAIL_JUNK = /[,:|\-–—…]+$/u;
const CLOSING_WRAP = /["'”’»)\]\}]+$/u;

function stripTrailJunk(text: string): string {
  let t = text.trim();
  t = t.replace(/…+$/u, "").replace(/\.{3,}$/u, "").trim();
  t = t.replace(CLOSING_WRAP, "").replace(TRAIL_JUNK, "").trim();
  return t;
}

/** Headline: tidy only — never force an ending mark. */
export function polishHeadline(headline: string): string {
  let h = normalizeInternalPunct(headline);
  if (!h) return h;
  // Drop decorative trailing junk / ellipsis; keep natural . ! ? ; । if already there.
  h = h.replace(/…+$/u, "").replace(/\.{3,}$/u, "").trim();
  h = h.replace(/[,:|\-–—]+$/u, "").trim();
  return h;
}

/** English-only: capitalize starts; light a→an before vowel letters; leave morphology alone. */
function polishEnglishGrammar(text: string): string {
  let t = text.replace(/\s+/g, " ").trim();
  if (!t) return t;
  // Capitalize first letter and letter after . ! ?
  t = t.replace(/(^|[.!?]\s+)([a-z])/g, (_, pre: string, ch: string) => pre + ch.toUpperCase());
  // "a apple" → "an apple" (letter-vowel heuristic; news leads rarely hit "university" edge cases)
  t = t.replace(/\b([Aa])\s+(?=[aeiouAEIOU])/g, (_, a: string) => (a === "A" ? "An" : "an") + " ");
  // "an book" → "a book" when next letter is a clear consonant (not silent-h words)
  t = t.replace(/\b([Aa])n\s+(?=[bcdfgjklmnpqrstvwxyzBCDFGHJKLMNPQRSTVWXYZ])/g, (_, a: string) =>
    (a === "A" ? "A" : "a") + " ",
  );
  return t.replace(/\s+/g, " ").trim();
}

/**
 * Free local grammar tidy before budgeting / seal.
 * en: light article + sentence-case fixes. te/hi: spacing/punct only (no morphology rewrites).
 */
export function polishCardCopy(
  headline: string,
  body: string,
  lang?: string | null,
): { headline: string; body: string } {
  const code = (lang || "").toLowerCase();
  let h = stripMixedScriptClutter(headline.replace(/\s+/g, " ").trim(), lang);
  let b = stripMixedScriptClutter(body.replace(/\s+/g, " ").trim(), lang);
  h = normalizeInternalPunct(h);
  b = normalizeInternalPunct(b);
  if (code === "en" || !code) {
    h = polishEnglishGrammar(h);
    b = polishEnglishGrammar(b);
  }
  return { headline: h, body: b };
}

/** Compare key: NFKC lower, collapse space, strip trailing punct. */
function normalizeForEchoCompare(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[,:;.\-–—|।॥۔。！？!?…"'”’»)\]\}]+$/gu, "")
    .trim();
}

function echoTokens(text: string): Set<string> {
  const key = normalizeForEchoCompare(text).replace(/[^\p{L}\p{N}\s]+/gu, " ");
  return new Set(key.split(/\s+/).filter((t) => t.length >= 2));
}

function jaccardTokens(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const t of a) if (b.has(t)) inter += 1;
  const union = a.size + b.size - inter;
  return union > 0 ? inter / union : 0;
}

function firstBodySentenceSpan(body: string): { sentence: string; rest: string } {
  const b = body.replace(/\s+/g, " ").trim();
  if (!b) return { sentence: "", rest: "" };
  const ends = sentenceEndIndices(b);
  if (!ends.length) {
    const soft = b.search(/;/u);
    if (soft >= 0) {
      const end = extendPastClosing(b, soft);
      return { sentence: b.slice(0, end).trim(), rest: b.slice(end).trim() };
    }
    return { sentence: b, rest: "" };
  }
  const end = extendPastClosing(b, ends[0]!);
  return { sentence: b.slice(0, end).trim(), rest: b.slice(end).trim() };
}

function bodyTooThinAfterStrip(body: string): boolean {
  const t = body.trim();
  if (!t) return true;
  if (wordsOf(t).length < 8) return true;
  if (graphemeLength(t) < 40) return true;
  return false;
}

/**
 * Drop headline echo from the start of the body (exact prefix or near-dup first sentence).
 * If stripping would leave a thin/empty body, keep the original.
 */
export function stripHeadlineEchoFromBody(headline: string, body: string): string {
  const h = headline.replace(/\s+/g, " ").trim();
  const b = body.replace(/\s+/g, " ").trim();
  if (!h || !b) return b;

  const hKey = normalizeForEchoCompare(h);
  const bKey = normalizeForEchoCompare(b);
  if (hKey.length < 8) return b;

  // 1) Exact / punct-insensitive prefix of full headline.
  if (bKey.startsWith(hKey)) {
    // Map normalized prefix back roughly: trim leading chunk matching headline length in words.
    let stripped = b;
    const hWords = wordsOf(h);
    const bWords = wordsOf(b);
    if (hWords.length > 0 && bWords.length >= hWords.length) {
      const headSlice = bWords.slice(0, hWords.length).join(" ");
      if (normalizeForEchoCompare(headSlice) === hKey || bKey.startsWith(hKey)) {
        stripped = bWords.slice(hWords.length).join(" ").trim();
        // Also drop a leftover separator if body was "Headline. Rest..."
        stripped = stripped.replace(/^[,:;.\-–—|।॥]+\s*/u, "").trim();
      }
    }
    // Character-prefix fallback when word counts drift (Indic).
    if (stripped === b || !stripped) {
      const rawPrefix = b.slice(0, Math.min(b.length, h.length + 8));
      if (normalizeForEchoCompare(rawPrefix).startsWith(hKey) || bKey.startsWith(hKey)) {
        // Find end of first sentence if it is the echo, else cut by grapheme approx of headline.
        const { sentence, rest } = firstBodySentenceSpan(b);
        if (normalizeForEchoCompare(sentence).startsWith(hKey) || jaccardTokens(echoTokens(h), echoTokens(sentence)) >= 0.72) {
          stripped = rest;
        } else {
          const chars = graphemesOf(b);
          const cutAt = Math.min(chars.length, graphemeLength(h) + 2);
          stripped = chars.slice(cutAt).join("").replace(/^\s+/, "").replace(/^[,:;.\-–—|।॥]+\s*/u, "").trim();
        }
      }
    }
    if (!bodyTooThinAfterStrip(stripped)) return stripped;
    return b;
  }

  // 2) First sentence near-duplicate of headline.
  const { sentence, rest } = firstBodySentenceSpan(b);
  if (!sentence || !rest) return b;
  const sKey = normalizeForEchoCompare(sentence);
  const headTok = echoTokens(h);
  const sentTok = echoTokens(sentence);
  const jac = jaccardTokens(headTok, sentTok);
  const nearPrefix =
    sKey.startsWith(hKey) ||
    (hKey.length >= 12 && sKey.length >= hKey.length * 0.8 && hKey.startsWith(sKey.slice(0, Math.floor(hKey.length * 0.8))));
  const headlineInSentence =
    hKey.length >= 12 && sKey.includes(hKey) && hKey.length / Math.max(sKey.length, 1) >= 0.8;

  if (jac >= 0.72 || nearPrefix || headlineInSentence) {
    if (!bodyTooThinAfterStrip(rest)) return rest;
  }
  return b;
}

/**
 * Body: reseal complete sentences with language full stop (. en/te, । Hindi).
 * Never invent a period on an unpunctuated / mid-clause stub.
 */
export function ensureBodyMark(body: string, lang?: string | null): string {
  const closer = defaultCloser(lang);
  let b = normalizeInternalPunct(body);
  if (!b) return b;
  b = b.replace(/…+/gu, "").replace(/\.{3,}/g, "").trim();

  const parts: string[] = [];
  let start = 0;
  const ends = sentenceEndIndices(b);
  // No strong stop → not a finished sentence; do not fake-seal.
  if (!ends.length) return "";

  for (const idx of ends) {
    const end = extendPastClosing(b, idx);
    let chunk = b.slice(start, idx).trim();
    chunk = chunk.replace(TRAIL_JUNK, "").trim();
    if (chunk) parts.push(`${chunk}${closer}`);
    start = end;
    if (parts.length >= 2) break;
  }
  // Drop any leftover mid-clause after the last kept stop — never seal it.
  if (parts.length === 0) return "";
  return parts.join(" ").trim();
}

/** Prefer complete sentence inside budget for headline over mid-word chop. */
function trimHeadlineByGraphemes(headline: string, maxHeadGraphemes: number) {
  const h = headline.trim();
  if (graphemeLength(h) <= maxHeadGraphemes) return h;
  const chars = graphemesOf(h);
  let cut = chars.slice(0, maxHeadGraphemes).join("").trim();
  const cuts = headlineCutIndices(cut);
  const minKeep = Math.floor(maxHeadGraphemes * 0.45);
  const good = [...cuts].reverse().find((i) => i + 1 >= minKeep);
  if (good !== undefined) {
    return cut.slice(0, extendPastClosing(cut, good)).trim();
  }
  const sp = cut.lastIndexOf(" ");
  if (sp >= Math.floor(maxHeadGraphemes * 0.5)) cut = cut.slice(0, sp).trim();
  return cut.replace(TRAIL_PUNCT, "");
}

function scoreBodySentence(s: string): number {
  let n = 0;
  if (/\d/.test(s)) n += 3;
  if (OUTCOME_CUE.test(s)) n += 4;
  // Forward-looking / consequence verbs often carry the “what happens next” meaning.
  if (
    /\b(will|would|begin|start|set\s+to|expected\s+to|plans?\s+to|to\s+be\s+produced|court|tender|priorit)/i.test(
      s,
    )
  ) {
    n += 3;
  }
  if (s.length >= 40) n += 1;
  // Slightly prefer later/shorter outcome lines over long setup leads.
  if (s.length > 180) n -= 1;
  return n;
}

/** Keep text through the first strong sentence stop only (empty if none). */
function firstCompleteSentenceBody(body: string): string {
  const b = body.replace(/\s+/g, " ").trim();
  if (!b) return "";
  const ends = sentenceEndIndices(b);
  if (!ends.length) {
    const soft = b.search(/;/u);
    if (soft >= 0) return b.slice(0, extendPastClosing(b, soft)).trim();
    return "";
  }
  return b.slice(0, extendPastClosing(b, ends[0]!)).trim();
}

/**
 * Keep only complete sentences (max 2). Prefer outcome-bearing sentence when dropping.
 * Never keep an incomplete trailing clause — that becomes a mid-sentence sealed stub.
 */
export function tidyTruncatedBody(body: string): string {
  const raw = body.trim();
  if (!raw) return raw;
  let core = raw.replace(/…+$/u, "").replace(/\.{3,}$/u, "").trim();
  if (!core) return "";

  // Always drop incomplete tails (no "keep ≥2 word stub" — those seal as chopped endings).
  if (!endsWithSentenceStop(core) && !/;["'”’»)\]\}]*$/u.test(core)) {
    const last = lastSentenceEndIndex(core);
    if (last >= 0) {
      core = core.slice(0, extendPastClosing(core, last)).trim();
    } else {
      const soft = core.search(/;/u);
      if (soft >= 0) core = core.slice(0, extendPastClosing(core, soft)).trim();
      else return "";
    }
  }

  const ends = sentenceEndIndices(core);
  if (ends.length === 0) {
    const soft = core.search(/;/u);
    if (soft >= 0) return core.slice(0, extendPastClosing(core, soft)).trim();
    // Mid-clause with no stop — discard (caller may fall back to a full original sentence).
    return "";
  }

  if (ends.length <= 2) {
    const keepThrough = ends[ends.length - 1]!;
    return core.slice(0, extendPastClosing(core, keepThrough)).trim();
  }

  // More than 2 sentences — keep best pair (prefer first + highest-scoring later).
  const sentences: string[] = [];
  let start = 0;
  for (const idx of ends) {
    const end = extendPastClosing(core, idx);
    const chunk = core.slice(start, end).trim();
    if (chunk) sentences.push(chunk);
    start = end;
  }
  if (sentences.length <= 2) return sentences.join(" ").trim();
  const first = sentences[0]!;
  let bestIdx = 1;
  let bestScore = scoreBodySentence(sentences[1]!);
  for (let i = 2; i < sentences.length; i++) {
    const sc = scoreBodySentence(sentences[i]!);
    if (sc > bestScore) {
      bestScore = sc;
      bestIdx = i;
    }
  }
  return `${first} ${sentences[bestIdx]}`.trim();
}

/** Trailing function words that make a grapheme-cut headline feel unfinished. */
const DANGLING_HEAD_TAIL =
  /^(the|a|an|of|to|in|for|on|at|by|from|with|and|or|as|is|are|was|were|be|been|that|this|these|those|into|onto|over|under|about|after|before|की|के|का|को|से|ने|में|पर|और|या|నుంచి|లో|కు|మరియు|ఒక|ఈ|ఆ)$/i;

/** Drop dangling short tails after a grapheme/word trim (e.g. "… downtown the"). */
export function stripDanglingHeadlineTail(headline: string): string {
  let words = wordsOf(headline.replace(TRAIL_PUNCT, "").trim());
  while (words.length > 3) {
    const last = words[words.length - 1]!.replace(TRAIL_PUNCT, "").trim();
    if (!last || !DANGLING_HEAD_TAIL.test(last)) break;
    words = words.slice(0, -1);
  }
  return words.join(" ").replace(TRAIL_PUNCT, "").trim();
}

/** True when body is a finished clause (strong stop or soft `;`). */
function isCompleteBodyClause(text: string): boolean {
  const t = text.trim();
  if (!t) return false;
  if (endsWithSentenceStop(t)) return true;
  if (/;["'”’»)\]\}]*$/u.test(t)) return true;
  return sentenceEndIndices(t).length > 0;
}

/** Split body into complete sentence chunks (stop included). */
function bodySentences(body: string): string[] {
  const b = body.replace(/\s+/g, " ").trim();
  if (!b) return [];
  const ends = sentenceEndIndices(b);
  if (!ends.length) return isCompleteBodyClause(b) ? [b] : [];
  const out: string[] = [];
  let start = 0;
  for (const idx of ends) {
    const end = extendPastClosing(b, idx);
    const chunk = b.slice(start, end).trim();
    if (chunk) out.push(chunk);
    start = end;
  }
  return out;
}

/**
 * Prefer who/what + outcome when both fit; otherwise the single sentence with
 * the strongest meaning (outcome cues), never a mid-clause stub.
 */
function pickMeaningBody(
  headline: string,
  body: string,
  maxGraphemes: number,
): { headline: string; body: string } {
  let h = headline.trim();
  const sentences = bodySentences(body);
  if (sentences.length === 0) return { headline: h, body: "" };
  if (sentences.length === 1) {
    const only = sentences[0]!;
    while (
      combinedGraphemeLength(h, only) > maxGraphemes &&
      wordsOf(h).length > 4
    ) {
      h = stripDanglingHeadlineTail(trimWords(h, wordsOf(h).length - 1, true));
    }
    if (combinedGraphemeLength(h, only) <= maxGraphemes) {
      return { headline: h, body: only };
    }
    return { headline: h, body: "" };
  }

  // Prefer first + best later (outcome-weighted), else first+second.
  let bestIdx = 1;
  let bestScore = scoreBodySentence(sentences[1]!);
  for (let i = 2; i < sentences.length; i++) {
    const sc = scoreBodySentence(sentences[i]!);
    if (sc > bestScore) {
      bestScore = sc;
      bestIdx = i;
    }
  }
  const pair = `${sentences[0]} ${sentences[bestIdx]}`.trim();

  let hPair = h;
  while (
    combinedGraphemeLength(hPair, pair) > maxGraphemes &&
    wordsOf(hPair).length > 4
  ) {
    hPair = stripDanglingHeadlineTail(trimWords(hPair, wordsOf(hPair).length - 1, true));
  }
  if (combinedGraphemeLength(hPair, pair) <= maxGraphemes) {
    return { headline: hPair, body: pair };
  }

  // Pair still too long — keep the single sentence with more meaning (outcome > lead).
  let pick = sentences[0]!;
  let pickScore = scoreBodySentence(pick);
  for (let i = 1; i < sentences.length; i++) {
    const sc = scoreBodySentence(sentences[i]!);
    // Prefer outcome-bearing lines when dropping to one sentence.
    if (sc > pickScore) {
      pick = sentences[i]!;
      pickScore = sc;
    }
  }
  let hOne = h;
  while (
    combinedGraphemeLength(hOne, pick) > maxGraphemes &&
    wordsOf(hOne).length > 4
  ) {
    hOne = stripDanglingHeadlineTail(trimWords(hOne, wordsOf(hOne).length - 1, true));
  }
  if (combinedGraphemeLength(hOne, pick) <= maxGraphemes) {
    return { headline: hOne, body: pick };
  }
  // Last resort: first sentence only with shrunken head.
  const first = sentences[0]!;
  while (
    combinedGraphemeLength(hOne, first) > maxGraphemes &&
    wordsOf(hOne).length > 4
  ) {
    hOne = stripDanglingHeadlineTail(trimWords(hOne, wordsOf(hOne).length - 1, true));
  }
  if (combinedGraphemeLength(hOne, first) <= maxGraphemes) {
    return { headline: hOne, body: first };
  }
  return { headline: hOne, body: "" };
}

function trimBodyByGraphemes(headline: string, body: string, maxGraphemes: number) {
  const b = body.trim();
  const head = headline.trim();
  if (combinedGraphemeLength(head, b) <= maxGraphemes) return b;
  const budget = Math.max(0, maxGraphemes - graphemeLength(head) - (head && b ? 1 : 0));
  if (budget <= 0) return "";
  const chars = graphemesOf(b);
  if (chars.length <= budget) return b;
  let cut = chars.slice(0, budget).join("").trim();
  // Prefer last strong stop even if earlier (~35%) so Indic long clauses still cut clean.
  const minKeep = Math.floor(budget * 0.35);
  const sentAt = lastSentenceEndIndex(cut);
  if (sentAt >= minKeep) {
    return cut.slice(0, extendPastClosing(cut, sentAt)).trim();
  }
  const soft = cut.lastIndexOf(";");
  if (soft >= minKeep) {
    return cut.slice(0, extendPastClosing(cut, soft)).trim();
  }
  const sp = cut.lastIndexOf(" ");
  if (sp >= Math.floor(budget * 0.55)) cut = cut.slice(0, sp).trim();
  return cut.replace(TRAIL_PUNCT, "").trim();
}

/**
 * Fit a card edition for storage / API / display:
 * 1) soft whitespace-word ceiling
 * 2) hard combined graphemes ≤ maxGraphemes
 * 3) headline: meaning cut only (no forced end mark)
 * 4) strip headline echo from body lead
 * 5) body: language full stop (. / Hindi ।)
 */
export function fitCardEdition(
  headline: string,
  body: string,
  opts?: { maxWords?: number; maxGraphemes?: number; language?: string | null },
): { headline: string; body: string } {
  const maxWords = opts?.maxWords ?? MAX_CARD_WORDS;
  const maxGraphemes = opts?.maxGraphemes ?? MAX_CARD_GRAPHEMES;
  const lang = opts?.language ?? null;

  // Free grammar tidy + clutter strip before budgeting; preserve word spaces.
  // Headline: first meaning stop only (. ! ? ; Indic) — never cut on ':'. No forced closer.
  const polished = polishCardCopy(headline, body, lang);
  let h = firstSentence(polished.headline);
  let b = polished.body;
  const originalBody = b;

  const maxHeadWords = Math.min(14, Math.max(4, Math.floor(maxWords * 0.25)));
  if (wordsOf(h).length > maxHeadWords) {
    h = trimWords(h, maxHeadWords, true);
    h = firstSentence(h);
    h = stripDanglingHeadlineTail(h);
  }

  const bodyBudget = Math.max(0, maxWords - wordsOf(h).length);
  if (wordsOf(b).length > bodyBudget) b = trimWords(b, bodyBudget, true);

  while (wordCount(h) + wordCount(b) > maxWords && wordsOf(b).length > 0) {
    b = trimWords(b, wordsOf(b).length - 1, true);
  }
  while (wordCount(h) + wordCount(b) > maxWords && wordsOf(h).length > 4) {
    h = trimWords(h, wordsOf(h).length - 1, true);
    h = firstSentence(h);
    h = stripDanglingHeadlineTail(h);
  }

  const maxHeadGraphemes = Math.min(
    MAX_HEAD_GRAPHEMES,
    Math.max(40, Math.floor(maxGraphemes * 0.4)),
  );
  h = trimHeadlineByGraphemes(h, maxHeadGraphemes);
  h = firstSentence(h);
  h = stripDanglingHeadlineTail(h);

  b = trimBodyByGraphemes(h, b, maxGraphemes);
  b = tidyTruncatedBody(b);
  b = trimBodyByGraphemes(h, b, maxGraphemes);
  b = tidyTruncatedBody(b);
  b = b.replace(/…+$/u, "").replace(/\.{3,}$/u, "").trim();

  // Mid-clause cut with no stop → try one complete sentence from the original body.
  if (!b) {
    const one = firstCompleteSentenceBody(originalBody);
    if (isCompleteBodyClause(one) && combinedGraphemeLength(h, one) <= maxGraphemes) {
      b = one;
    }
  }

  while (combinedGraphemeLength(h, b) > maxGraphemes && wordsOf(h).length > 3) {
    h = trimWords(h, wordsOf(h).length - 1, true);
    h = firstSentence(h);
    h = stripDanglingHeadlineTail(h);
    b = trimBodyByGraphemes(h, b, maxGraphemes);
    b = tidyTruncatedBody(b);
  }

  h = polishHeadline(stripDanglingHeadlineTail(h));
  b = stripHeadlineEchoFromBody(h, b);
  b = tidyTruncatedBody(b);
  if (!b) {
    const one = firstCompleteSentenceBody(originalBody);
    if (isCompleteBodyClause(one) && combinedGraphemeLength(h, one) <= maxGraphemes) {
      b = one;
    }
  }

  // Prefer who/what + outcome from the full original body (not the already-trimmed stub).
  {
    const meaning = pickMeaningBody(h, originalBody, maxGraphemes);
    h = polishHeadline(stripDanglingHeadlineTail(meaning.headline));
    b = meaning.body;
  }

  b = ensureBodyMark(b, lang);

  // Body seal may add a grapheme — never word-chop mid-sentence; cut on sentence boundaries.
  let guard = 0;
  while (combinedGraphemeLength(h, b) > maxGraphemes && wordsOf(b).length > 1 && guard < 12) {
    const before = b;
    const meaning = pickMeaningBody(h, b, maxGraphemes);
    h = polishHeadline(stripDanglingHeadlineTail(meaning.headline));
    b = ensureBodyMark(meaning.body, lang);
    if (b === before && h === meaning.headline) break;
    guard += 1;
  }
  guard = 0;
  while (combinedGraphemeLength(h, b) > maxGraphemes && wordsOf(h).length > 3 && guard < 12) {
    h = polishHeadline(stripDanglingHeadlineTail(trimWords(h, wordsOf(h).length - 1, true)));
    h = firstSentence(h);
    h = stripDanglingHeadlineTail(h);
    const meaning = pickMeaningBody(h, b || originalBody, maxGraphemes);
    h = polishHeadline(stripDanglingHeadlineTail(meaning.headline));
    b = ensureBodyMark(meaning.body, lang);
    guard += 1;
  }

  return { headline: h, body: b };
}

/** Body-only display trim (headline already shown separately). */
export function fitCardBodyDisplay(
  headline: string,
  body: string,
  opts?: { maxWords?: number; maxGraphemes?: number; language?: string | null },
) {
  return fitCardEdition(headline, body, opts).body;
}
