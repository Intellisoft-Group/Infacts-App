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

/** Strip HTML leftovers and common RSS / publisher boilerplate (no invention). */
export function scrubSourceText(raw: string) {
  let t = stripInvisibleChars(raw)
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/gi, "'");

  // Second pass after entity decode (e.g. &amp;zwnj; → &zwnj;)
  t = stripInvisibleChars(t);

  const cutPatterns = [
    /\b(?:also\s+read|read\s+more|related\s+(?:news|stories|articles)|click\s+here|share\s+this|follow\s+us|subscribe)\b[\s\S]*$/i,
    /\b(?:ఇంకా\s+చదవండి|మరిన్ని\s+వార్తలు)\b[\s\S]*$/u,
    /\b(?:और\s+पढ़ें|यह\s+भी\s+पढ़ें)\b[\s\S]*$/u,
    /\b(?:மேலும்\s+படிக்க|தொடர்புடைய\s+செய்திகள்)\b[\s\S]*$/u,
  ];
  for (const re of cutPatterns) t = t.replace(re, " ");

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
