/** Strip invisible joiners / HTML entities that leak into Telugu/Hindi/English cards. */
export function stripInvisibleChars(raw: string) {
  return raw
    // Named entities (often left undecoded in CMS HTML)
    .replace(/&zwnj;/gi, "")
    .replace(/&zwj;/gi, "")
    .replace(/&lrm;/gi, "")
    .replace(/&rlm;/gi, "")
    .replace(/&shy;/gi, "")
    // Numeric ZWNJ / ZWJ / ZWSP / BOM
    .replace(/&#(?:8203|8204|8205|65279);/g, "")
    .replace(/&#x0*200[b-dB-D];/gi, "")
    .replace(/&#x0*feff;/gi, "")
    // Actual Unicode invisibles
    .replace(/[\u200B-\u200D\uFEFF\u00AD]/g, "");
}

/** Decode common HTML entities; invisibles → empty; nbsp → space. */
export function decodeHtmlEntities(raw: string) {
  return stripInvisibleChars(raw)
    .replace(/&nbsp;/gi, " ")
    .replace(/\u00A0/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/&#(\d+);/g, (_, n) => {
      const code = Number(n);
      if (!Number.isFinite(code)) return "";
      if (code === 8203 || code === 8204 || code === 8205 || code === 65279 || code === 173) return "";
      if (code === 160) return " ";
      try {
        return String.fromCodePoint(code);
      } catch {
        return "";
      }
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => {
      const code = parseInt(h, 16);
      if (!Number.isFinite(code)) return "";
      if (code === 0x200b || code === 0x200c || code === 0x200d || code === 0xfeff || code === 0xad) {
        return "";
      }
      if (code === 0xa0) return " ";
      try {
        return String.fromCodePoint(code);
      } catch {
        return "";
      }
    });
}

/**
 * Fix detached Indic vowel/marks without deleting legitimate word spaces.
 * Mid-word span breaks are already handled by stripping inline tags to "".
 * Do NOT join adjacent Indic words — that squashed cards (మోదీకుసమావేశం).
 */
export function repairIndicOrthography(raw: string) {
  let t = raw.normalize("NFC");
  // Space before dependent vowel / virama / anusvara etc. after an Indic letter.
  t = t.replace(/([\u0900-\u0D7F])\s+([\p{Mn}\p{Mc}])/gu, "$1$2");
  // Normalize whitespace only — never delete spaces between words.
  return t.replace(/\s+/g, " ").trim();
}

/** Drop Topic:/Category:/Breaking:/dateline/read-time/arrows/hashtags/`...` clutter. */
export function stripLeadMetadata(raw: string) {
  let t = raw.replace(/\s+/g, " ").trim();
  // Trailing ellipsis junk
  t = t.replace(/(?:\s*\.{3}|\s*…)+\s*$/u, "").trim();
  t = t.replace(/…+/gu, "").replace(/\.{3,}/g, " ").replace(/\s+/g, " ").trim();
  // Arrows / guillemets often used as UI crumbs
  t = t.replace(/[→←«»›‹]+/gu, " ");
  // Hashtags (topic chips)
  t = t.replace(/#[\p{L}\p{N}_]+/gu, " ");
  // Leading labels (optionally one short English value token before the story)
  t = t.replace(
    /^(?:topic|category|section|tags?|breaking|live|published|updated|reading\s*time|read\s*time)\s*:\s*(?:[A-Za-z][\w&/-]{0,24}\s+)?/i,
    "",
  );
  // Bare Breaking:/Live: without colon value
  t = t.replace(/^(?:breaking|live)\b\s*[-–—:]?\s*/i, "");
  // "MP News:" / "City Name:" / "AP News:" Latin dateline prefix (keep rest)
  t = t.replace(/^[A-Za-z][A-Za-z0-9 .&'-]{1,40}\s*:\s+/, "");
  // Reading-time crumbs (EN + common Indic)
  t = t.replace(/\b\d{1,2}\s*(?:min|mins|minutes|hr|hrs)\s*read\b/gi, " ");
  t = t.replace(/\b\d{1,2}\s*నిమిషాల?\s*చదువు\b/gu, " ");
  t = t.replace(/\b\d{1,2}\s*मिनट\s*(?:का\s*)?(?:पठन|阅读)?\b/gu, " ");
  // Clock / AM-PM crumbs
  t = t.replace(/\b\d{1,2}:\d{2}\s*(?:am|pm|AM|PM)\b/g, " ");
  t = t.replace(/\b(?:am|pm)\b/gi, " ");
  // Leading date / time crumbs
  t = t.replace(
    /^(?:\d{1,2}[:/.-]\d{1,2}(?:[:/.-]\d{2,4})?)\s*[-–—:]?\s*/i,
    "",
  );
  return t.replace(/\s+/g, " ").trim();
}

/** Whitespace word count for thin-body gates. */
export function whitespaceWordCount(text: string) {
  return text.replace(/\s+/g, " ").trim().split(/\s+/).filter(Boolean).length;
}

/**
 * True when `.` at index is a decimal (3.5) or common abbreviation (Dr./Rs.),
 * not a sentence end — used when slicing / trimming cards.
 */
export function isFalseSentenceDot(text: string, index: number) {
  if (text[index] !== ".") return false;
  const before = text[index - 1] || "";
  const after = text[index + 1] || "";
  if (/\d/.test(before) && /\d/.test(after)) return true;
  const pre = text.slice(0, index);
  if (/(?:^|\s)(?:Dr|Mr|Mrs|Ms|Rs|No|Vol|vs|Inc|Ltd|Jr|Sr|St)$/i.test(pre)) return true;
  return false;
}

/** Card failed free pre-publish quarantine (junk markers / too thin). */
export function cardNeedsQuarantine(headline: string, body: string): string | null {
  const h = headline.replace(/\s+/g, " ").trim();
  const b = body.replace(/\s+/g, " ").trim();
  const blob = `${h}\n${b}`;
  if (!b || whitespaceWordCount(b) < 20) return "body_too_thin";
  if (/(?:\.{3}|…)\s*$/u.test(h) || /(?:\.{3}|…)\s*$/u.test(b)) return "trailing_ellipsis";
  if (/→/.test(blob)) return "arrow_junk";
  if (/#\s*[\p{L}\p{N}_]/u.test(blob) || /(?:^|\s)#[\p{L}\p{N}_]+/u.test(blob)) return "hashtag_junk";
  if (/\b(?:topic|category)\s*:/i.test(blob)) return "meta_label";
  return null;
}

/**
 * For te/hi cards: strip Latin outlet prefixes and parenthetical English tags
 * like "MP News:" or "(PM Modi)" that clutter native script.
 */
export function stripMixedScriptClutter(text: string, lang?: string | null) {
  const code = (lang || "").toLowerCase();
  let t = text.replace(/\s+/g, " ").trim();
  // Ellipsis cutoffs → drop (never leave "...")
  t = t.replace(/…+/gu, "").replace(/\.{3,}/g, "").replace(/\s+/g, " ").trim();
  if (code !== "te" && code !== "hi") return t;

  t = t.replace(/^[A-Za-z][A-Za-z0-9 .&'-]{1,40}\s*:\s+/, "");
  // Parenthetical Latin-only asides
  t = t.replace(/\(\s*[A-Za-z][A-Za-z0-9 .,'&-]{1,40}\s*\)/g, " ");
  // Latin crumbs between Indic (keep spaces)
  t = t.replace(/([\u0900-\u0D7F\p{Mn}\p{Mc}])\s*[A-Za-z]{2,24}\s*(?=[\u0900-\u0D7F])/gu, "$1 ");
  return t.replace(/\s+/g, " ").trim();
}

/**
 * After metadata strip: keep ~150–250 words, cut at a sentence boundary when possible.
 * Preserves word spaces; never mid-word chop.
 */
export function clipLeadToWordBudget(
  raw: string,
  opts?: { minWords?: number; maxWords?: number },
) {
  const minWords = opts?.minWords ?? 150;
  const maxWords = opts?.maxWords ?? 250;
  const t = stripLeadMetadata(raw.replace(/\s+/g, " ").trim());
  if (!t) return "";
  const words = t.split(/\s+/).filter(Boolean);
  if (words.length <= maxWords) return t;

  const hard = words.slice(0, maxWords).join(" ");
  // Prefer last strong stop inside the window (and at/after minWords).
  // Skip decimals (3.5) and abbreviations (Dr./Rs.).
  const stopRe = /[.!?।॥۔。！？]/gu;
  let best = -1;
  let m: RegExpExecArray | null;
  while ((m = stopRe.exec(hard)) !== null) {
    if (m[0] === "." && isFalseSentenceDot(hard, m.index)) continue;
    const prefix = hard.slice(0, m.index + 1);
    if (prefix.split(/\s+/).filter(Boolean).length >= Math.min(minWords, maxWords)) {
      best = m.index;
    }
  }
  if (best >= 0) {
    let end = best + 1;
    while (end < hard.length && /["'”’»)\]\}]/.test(hard[end]!)) end += 1;
    return hard.slice(0, end).trim();
  }
  // No sentence stop — cut on last space (already word-aligned).
  return hard.trim();
}

const BLOCK_TAG_RE =
  /<\/?(?:p|br|div|li|tr|td|th|section|article|blockquote|ul|ol|table|hr|h[1-6]|header|footer|nav|main|aside)(?:\s[^>]*)?\/?>/gi;

const INLINE_TAG_RE =
  /<\/?(?:span|b|strong|a|em|i|u|font|small|mark|time|label|sup|sub|wbr|abbr|cite|code|dfn|kbd|samp|var|q|s|strike|del|ins|ruby|rt|rp)(?:\s[^>]*)?\/?>/gi;

/** Strip HTML leftovers and common RSS / publisher boilerplate (no invention). */
export function scrubSourceText(raw: string) {
  // 1) Entities + invisibles, then NFC so matras stay bound.
  let t = decodeHtmlEntities(raw).normalize("NFC");

  // 2) Drop non-content blocks.
  t = t
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ");

  // 3) Block tags → newline (structure); inline → empty (never space — mid-word spans).
  t = t.replace(BLOCK_TAG_RE, "\n");
  t = t.replace(INLINE_TAG_RE, "");
  // Any remaining tags → empty (safer for Indic than inserting spaces).
  t = t.replace(/<[^>]+>/g, "");

  // 4) Second invisibles pass after entity/tag decode.
  t = stripInvisibleChars(t);

  const cutPatterns = [
    /\b(?:also\s+read|read\s+more|related\s+(?:news|stories|articles)|click\s+here|share\s+this|follow\s+us|subscribe)\b[\s\S]*$/i,
    /\b(?:ఇంకా\s+చదవండి|మరిన్ని\s+వార్తలు)\b[\s\S]*$/u,
    /\b(?:और\s+पढ़ें|यह\s+भी\s+पढ़ें)\b[\s\S]*$/u,
    /\b(?:மேலும்\s+படிக்க|தொடர்புடைய\s+செய்திகள்)\b[\s\S]*$/u,
  ];
  for (const re of cutPatterns) t = t.replace(re, " ");

  // 5) Whitespace normalize (never delete word spaces), metadata, Indic crumb glue only.
  t = t.replace(/\s+/g, " ").trim();
  t = stripLeadMetadata(t);
  t = repairIndicOrthography(t);
  return t.replace(/\s+/g, " ").trim();
}

/** Title/URL markers that look like columnist / sponsored / exclusive partner copy. */
const EXCLUSIVE_TITLE_RE =
  /\b(columnist|columns?|opinion\s+piece|op-?ed|sponsored|partner\s+content|advertorial|exclusive\s+column)\b|कॉलमिस्ट|कॉलम|ओपिनियन|कॉलमनिस्ट|కాలమిస్ట్|కాలమ్|கட்டுரையாளர்|கருத்துப்\s*பக்கம்/i;

export function looksExclusiveItem(title: string, url?: string | null) {
  const blob = `${title} ${url ?? ""}`;
  return EXCLUSIVE_TITLE_RE.test(blob);
}

/** Cheap signals of AI-slop / fabricated / non-news filler (title/body/url). */
const FABRICATED_RE =
  /\b(ai[\s-]?generated|chatgpt|gemini\s+wrote|made[\s-]?up|fake\s+news|entirely\s+fictional|astrology\s+prediction|daily\s+horoscope|horoscope\s+today|vastu\s+tips|generated\s+by\s+ai|this\s+is\s+not\s+real\s+news|moral[\s-]?stories?|jyotishyam|astrology|horoscope|rasiphal|raashi|jathakam)\b|ఏఐ\s*రూపొందించిన|నకిలీ\s*వార్త|జాతకం|రాశిఫలం|జ్యోతిష్యం|नकली\s*खबर|राशिफल|ज्योतिष/i;

/**
 * Astrology / spiritual filler paths — never enter the news queue from any publisher.
 * Main/News RSS often includes these even when a dedicated feed is off.
 */
const BLOCKED_SOURCE_PATH_RE =
  /\/(jyotishyam|astrology|horoscope|rasifal|rashifal|raashi|rashi|vastu|moral-stories|dharma|spiritual|panchang|kundli|numerology|tarot)(\/|$|[-_])/i;

const ASTROLOGY_FEED_RE =
  /\b(jyotishyam|astrology|horoscope|rashifal|rasifal|vastu|panchang|kundli|numerology|tarot|ज्योतिष|राशिफल|జ్యోతిష్యం|రాశిఫలం)\b/i;

export function looksBlockedSourceUrl(url?: string | null) {
  const u = (url || "").trim();
  if (!u) return false;
  return BLOCKED_SOURCE_PATH_RE.test(u);
}

/** Dedicated astrology feeds (name or URL) — skip entire poll. */
export function looksAstrologyFeed(name?: string | null, feedUrl?: string | null) {
  return ASTROLOGY_FEED_RE.test(`${name ?? ""} ${feedUrl ?? ""}`);
}

export function looksFabricatedItem(
  title: string,
  body?: string | null,
  url?: string | null,
) {
  if (looksBlockedSourceUrl(url)) return true;
  const blob = `${title}\n${body ?? ""}\n${url ?? ""}`;
  return FABRICATED_RE.test(blob);
}

/** Normalize headline for cheap cross-feed duplicate compare. */
export function normalizeHeadlineKey(raw: string) {
  return raw
    .toLowerCase()
    .normalize("NFKC")
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function headlineTokens(raw: string): Set<string> {
  const key = normalizeHeadlineKey(raw);
  const parts = key.split(" ").filter((t) => t.length >= 2);
  return new Set(parts);
}

/**
 * Same news event across outlets: high token overlap or near-identical key.
 * Prefer skipping a second card over publishing the same story twice.
 */
export function isNearDuplicateHeadline(
  candidate: string,
  recent: string[],
  opts?: { minJaccard?: number },
) {
  const minJ = opts?.minJaccard ?? 0.55;
  const aKey = normalizeHeadlineKey(candidate);
  if (aKey.length < 12) return false;
  const a = headlineTokens(candidate);
  if (a.size < 3) return false;

  for (const other of recent) {
    const bKey = normalizeHeadlineKey(other);
    if (!bKey) continue;
    if (aKey === bKey) return true;
    if (aKey.includes(bKey) || bKey.includes(aKey)) {
      const shorter = Math.min(aKey.length, bKey.length);
      if (shorter >= 24) return true;
    }
    const b = headlineTokens(other);
    if (b.size < 3) continue;
    let inter = 0;
    for (const t of a) if (b.has(t)) inter += 1;
    const union = a.size + b.size - inter;
    if (union > 0 && inter / union >= minJ) return true;
  }
  return false;
}
