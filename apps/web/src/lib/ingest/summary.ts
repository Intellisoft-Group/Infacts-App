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

function isIndicToken(w: string) {
  return /^[\u0900-\u0D7F\p{Mn}\p{Mc}]+$/u.test(w);
}

/** True for syllable fragments like గు / క — not full words like వార్త. */
function isShortIndicFragment(w: string) {
  // Code points: consonant+matra is typically 2; real words are longer.
  return [...w].length <= 2;
}

/**
 * Fix Indic mid-word spaces from CMS span wrappers / broken OCR.
 * - Drop space before dependent vowel / mark (Mn/Mc) after Indic letter.
 * - Within a run of Indic tokens, if any fragment is ≤2 code points, join the whole run
 *   (e.g. దివ్యాం గు లకు → దివ్యాంగులకు). Leave normal multi-word Indic alone.
 */
export function repairIndicOrthography(raw: string) {
  let t = raw.normalize("NFC");
  // Space before matra / virama / anusvara etc.
  t = t.replace(/([\u0900-\u0D7F])\s+([\p{Mn}\p{Mc}])/gu, "$1$2");

  const parts = t.split(/(\s+)/);
  const out: string[] = [];
  let i = 0;
  while (i < parts.length) {
    const part = parts[i]!;
    if (/^\s+$/.test(part) || !isIndicToken(part)) {
      out.push(part);
      i += 1;
      continue;
    }
    // Collect a run of Indic tokens (words + the spaces between them).
    const runWords: string[] = [part];
    let j = i + 1;
    while (j + 1 < parts.length && /^\s+$/.test(parts[j]!) && isIndicToken(parts[j + 1]!)) {
      runWords.push(parts[j + 1]!);
      j += 2;
    }
    const hasShort = runWords.some((w) => isShortIndicFragment(w));
    if (hasShort && runWords.length > 1) {
      out.push(runWords.join(""));
    } else {
      // Re-emit words with original single spaces.
      for (let k = 0; k < runWords.length; k++) {
        if (k > 0) out.push(" ");
        out.push(runWords[k]!);
      }
    }
    i = j;
  }
  return out.join("").replace(/\s+/g, " ").trim();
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

  // 5) Normalize whitespace for card text, then repair Indic orthography.
  t = t.replace(/\s+/g, " ").trim();
  return repairIndicOrthography(t).replace(/\s+/g, " ").trim();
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
  /\b(ai[\s-]?generated|chatgpt|gemini\s+wrote|made[\s-]?up|fake\s+news|entirely\s+fictional|astrology\s+prediction|daily\s+horoscope|horoscope\s+today|vastu\s+tips|generated\s+by\s+ai|this\s+is\s+not\s+real\s+news)\b|ఏఐ\s*రూపొందించిన|నకిలీ\s*వార్త|జాతకం|రాశిఫలం|नकली\s*खबर|राशिफल|ज्योतिष\s*भविष्य/i;

export function looksFabricatedItem(
  title: string,
  body?: string | null,
  url?: string | null,
) {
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
