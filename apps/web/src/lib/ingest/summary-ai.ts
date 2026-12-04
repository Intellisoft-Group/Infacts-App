import {
  CARD_TARGET_GRAPHEMES_AIM,
  CARD_TARGET_GRAPHEMES_MIN,
  combinedGraphemeLength,
  fitCardEdition,
  graphemeLength,
  MAX_CARD_GRAPHEMES,
  MAX_CARD_WORDS,
} from "../card-budget";
import { isNativeCard } from "./language-match";
import {
  clipLeadToWordBudget,
  repairIndicOrthography,
  scrubSourceText,
  stripMixedScriptClutter,
} from "./summary";

export type PunchySummary = {
  headline: string;
  body: string;
  places: string[];
  primaryPlace: string | null;
  national: boolean;
  /** Same news event as a recent published card (cross-feed). */
  duplicate: boolean;
  /** Source looks like fabricated / AI junk, not real reportable news. */
  fabricated: boolean;
  category: string | null;
  /** sarvam_v1 = paid rewrite; local_fit = free short-card path (no API). */
  method: "sarvam_v1" | "local_fit";
};

export type PunchySummaryResult =
  | { ok: true; summary: PunchySummary }
  | { ok: false; reason: string };

const SARVAM_CHAT_URL = "https://api.sarvam.ai/v1/chat/completions";

/**
 * Article excerpt sent to Sarvam (default 900 — leaner input ₹ vs old 1100).
 * Lead + place/outcome sentences are packed first — who/what/where at lower input cost.
 */
function sourceCharCap() {
  const raw = Number(process.env.SARVAM_SOURCE_CHAR_CAP || 900);
  if (!Number.isFinite(raw) || raw <= 0) return 900;
  return Math.min(8000, Math.floor(raw));
}
const TITLE_CHAR_CAP = 140;
/** Location names steered into Sarvam (organize still re-extracts server-side). */
const CANDIDATE_PLACE_CAP = 6;
/**
 * Card JSON is ~headline+body+places (~300–400 chars). Output is ₹25/1M — keep tight.
 * Reasoning stays off so this budget is visible content only.
 */
const MAX_OUT_TOKENS = 200;
/** Abort hung Sarvam calls so ingest does not sit on a paid wait. */
const SARVAM_FETCH_MS = 12_000;

/** Outcome / action cues — prefer these when packing follow-on sentences. */
const OUTCOME_CUE =
  /\b(arrest|arrested|kill|killed|die|died|dead|injur|approv|pass(ed)?|ban(ned)?|win|won|lost|order(ed)?|direct(ed)?|convict|sentence|launch|announc|fire|fired|resign|elect|vote|crash|flood|rescued?|award|fine[sd]?|₹|rs\.?)\b/i;

/**
 * Static system prompt — keep unchanging so Sarvam can cache the prefix (₹0.25/1M).
 * Focus: denser who/what/where/outcome cards. Body full-stop sealed locally (free).
 * Duplicate detection is local (pipeline) — not billed into this prompt.
 */
const SYSTEM_PROMPT =
  `Infacts short-news card. Reply ONLY JSON: ` +
  `{"headline":"...","body":"...","places":["..."],"primaryPlace":"...","national":false,"fabricated":false}. ` +
  `Language = user Lang only — pure native script and natural journalistic grammar with proper word spacing. ` +
  `Facts only from Article — never invent people, quotes, numbers, places, or outcomes. ` +
  `Spelling: accurate native orthography. Fix mid-word breaks / detached vowel signs only; never delete spaces between real words; never fuse a whole phrase into one token. ` +
  `No English outlet prefixes (MP News:, City:) or parenthetical English tags ((PM Modi)) inside Telugu/Hindi cards. ` +
  `Never output trailing "..." or ellipsis cutoffs anywhere. ` +
  `headline: punchy who/what (+ where if known); one clause; at least 6 words / ~40-85 graphemes; no Topic:/Category:/SEO/outlet labels. ` +
  `Never return a 1-3 word headline or stub title. Do not force headline ending punctuation. ` +
  `body: meaningful summary — at least 12 words; sentence (1) who/what/where/when, (2) concrete outcome (number, verdict, action). ` +
  `Never restate or open the body with the headline — add detail the headline does not already say. ` +
  `Never return a 1-3 word body. Prefer exact names/numbers from Article; one full outcome sentence beats two incomplete. ` +
  `Every body sentence must end complete with a finite verb + . (English/Telugu) or । (Hindi only); if over budget, drop the last incomplete sentence — never mid-word or mid-verb. ` +
  `headline+body ${CARD_TARGET_GRAPHEMES_MIN}-${MAX_CARD_GRAPHEMES} graphemes (aim ~${CARD_TARGET_GRAPHEMES_AIM}); never over ${MAX_CARD_GRAPHEMES}. ` +
  `places: 0-3, most-specific first; prefer exact Places spellings. ` +
  `primaryPlace: main place (locality>mandal>district>state); if a Places name appears in Title/Article, use that exact most-specific one. ` +
  `Do not invent places absent from Article/Places. ` +
  `national: true only when no local/state place fits; else false and set primaryPlace. ` +
  `fabricated: true for fake/AI junk, rumor, or astrology filler; else false.`;

/**
 * Pack lead + high-signal follow-ons under cap (better summary signal, same ₹).
 * Scores by title overlap, places, digits, and outcome cues.
 */
function packExcerpt(
  body: string,
  cap: number,
  candidates: string[],
  title = "",
): string {
  const text = clipLeadToWordBudget(
    scrubSourceText(body || "").replace(/\s+/g, " ").trim(),
  );
  if (!text) return "";
  if (text.length <= cap) return text;

  const paras = text.split(/(?<=[.!?।॥])\s+/).filter(Boolean);
  const candLower = candidates.map((c) => c.toLowerCase()).filter((c) => c.length >= 2);
  const titleTok = scrubSourceText(title)
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((t) => t.length >= 3)
    .slice(0, 12);

  const score = (p: string) => {
    const pl = p.toLowerCase();
    let s = 0;
    if (/\d/.test(p)) s += 3;
    if (OUTCOME_CUE.test(p)) s += 4;
    for (const c of candLower) if (pl.includes(c)) s += 3;
    for (const t of titleTok) if (pl.includes(t)) s += 2;
    if (p.length >= 40 && p.length <= 220) s += 1;
    return s;
  };

  // Slightly more lead for who/what; still within same char cap.
  const leadBudget = Math.floor(cap * 0.6);
  let lead = "";
  for (const p of paras) {
    const next = lead ? `${lead} ${p}` : p;
    if (next.length > leadBudget && lead.length >= Math.min(220, Math.floor(cap * 0.28))) {
      break;
    }
    lead = next;
    if (lead.length >= leadBudget) break;
  }
  if (!lead) lead = text.slice(0, leadBudget);
  if (lead.length >= cap) return lead.slice(0, cap);

  const room = cap - lead.length - 1;
  if (room < 60) return lead.slice(0, cap);

  const leadLower = lead.toLowerCase();
  const ranked = paras
    .filter((p) => !lead.includes(p))
    .map((p) => ({ p, s: score(p) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s);

  // Cap follow-ons: 1 if lead is rich, else 2 — denser signal, not more billable chars.
  const maxAdd = lead.length >= Math.floor(cap * 0.7) ? 1 : 2;
  let packed = lead;
  let added = 0;
  for (const { p } of ranked) {
    const pl = p.toLowerCase();
    const newPlace = candLower.some((c) => pl.includes(c) && !leadLower.includes(c));
    const hasOutcome = OUTCOME_CUE.test(p) || /\d/.test(p);
    const titleHit = titleTok.some((t) => pl.includes(t) && !leadLower.includes(t));
    if (!newPlace && !hasOutcome && !titleHit && added >= 1) continue;
    const next = `${packed} ${p}`;
    if (next.length > cap) continue;
    packed = next;
    added += 1;
    if (added >= maxAdd) break;
  }
  return packed.slice(0, cap);
}

const LANG_LABEL: Record<string, string> = {
  en: "English",
  te: "Telugu",
  hi: "Hindi",
};

function whitespaceWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

/**
 * Reject stub cards (old bug: 1–3 word headline/body).
 * Uses word count + graphemes so Indic short lines are caught too.
 */
export function isThinCard(headline: string, body: string): boolean {
  const h = headline.trim();
  const b = body.trim();
  if (!h || !b) return true;
  const hw = whitespaceWords(h);
  const bw = whitespaceWords(b);
  if (hw <= 3 || bw <= 3) return true;
  if (hw < 5 && graphemeLength(h) < 28) return true;
  if (bw < 10 && graphemeLength(b) < 70) return true;
  if (combinedGraphemeLength(h, b) < 140) return true;
  return false;
}

/** Free salvage when Sarvam returns a stub — fit title + lead locally (no second API bill). */
function salvageCardFromSource(input: {
  language: string;
  title: string;
  body: string;
  candidates: string[];
}): { headline: string; body: string } | null {
  const language = (input.language || "en").toLowerCase();
  const title = scrubSourceText(input.title || "");
  const packed = packExcerpt(input.body || "", sourceCharCap(), input.candidates, title);
  if (!title || packed.length < 80) return null;
  const fitted = fitCardEdition(title, packed, {
    maxWords: MAX_CARD_WORDS,
    maxGraphemes: MAX_CARD_GRAPHEMES,
    language,
  });
  if (!fitted.headline || !fitted.body) return null;
  if (!isNativeCard(language, fitted.headline, fitted.body)) return null;
  if (isThinCard(fitted.headline, fitted.body)) return null;
  return fitted;
}

type SarvamCardJson = {
  headline?: string;
  body?: string;
  places?: unknown;
  primaryPlace?: unknown;
  national?: unknown;
  duplicate?: unknown;
  fabricated?: unknown;
};

function sarvamKey() {
  return (process.env.SARVAM_API_KEY || "").trim();
}

function summarizeModel() {
  return (process.env.SARVAM_SUMMARIZE_MODEL || "sarvam-105b").trim();
}

function repairJsonCandidate(raw: string): string {
  return raw
    .replace(/^\uFEFF/, "")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/,\s*([}\]])/g, "$1");
}

function extractJsonObject(raw: string): SarvamCardJson | null {
  const text = raw.trim();
  if (!text) return null;
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = repairJsonCandidate((fenced?.[1] || text).trim());
  const tryParse = (s: string) => {
    try {
      return JSON.parse(s) as SarvamCardJson;
    } catch {
      return null;
    }
  };
  const direct = tryParse(candidate);
  if (direct) return direct;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start >= 0 && end > start) {
    return tryParse(candidate.slice(start, end + 1));
  }
  return null;
}

/** Prefer exact / contained candidate spelling so organize can resolve our Location tree. */
function snapToCandidate(name: string, candidates: string[]): string | null {
  const n = scrubSourceText(name).trim().slice(0, 80);
  if (n.length < 2) return null;
  const nl = n.toLowerCase();
  const exact = candidates.find((c) => c.toLowerCase() === nl);
  if (exact) return exact;
  const contained = candidates.find((c) => {
    const cl = c.toLowerCase();
    return cl.length >= 3 && (nl.includes(cl) || cl.includes(nl));
  });
  return contained ?? n;
}

function normalizePlaces(raw: unknown, candidates: string[]): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    const snapped = snapToCandidate(String(item ?? ""), candidates);
    if (!snapped) continue;
    if (out.some((x) => x.toLowerCase() === snapped.toLowerCase())) continue;
    out.push(snapped);
    if (out.length >= 3) break;
  }
  return out;
}

function normalizePrimaryPlace(
  raw: unknown,
  places: string[],
  candidates: string[],
  sourceBlob: string,
): { primaryPlace: string | null; national: boolean } {
  const snapped = snapToCandidate(String(raw ?? ""), candidates);
  if (snapped) {
    return { primaryPlace: snapped, national: false };
  }
  if (places[0]) {
    return { primaryPlace: places[0], national: false };
  }
  // Fallback: first candidate that actually appears in title/article (cheaper than another API call).
  const blob = sourceBlob.toLowerCase();
  for (const c of candidates) {
    if (c.length >= 3 && blob.includes(c.toLowerCase())) {
      return { primaryPlace: c, national: false };
    }
  }
  return { primaryPlace: null, national: true };
}

type SarvamChatResponse = {
  choices?: Array<{
    finish_reason?: string;
    message?: {
      content?: string | null;
      reasoning_content?: string | null;
    };
  }>;
  error?: { message?: string; code?: string };
};

type SarvamCardResult = {
  headline: string;
  body: string;
  places: string[];
  primaryPlace: string | null;
  national: boolean;
  duplicate: boolean;
  fabricated: boolean;
};

/**
 * Compact Infacts card rewrite via Sarvam.
 * Short cached system + capped source = lower billing; place snap keeps allocation solid.
 */
async function summarizeWithSarvam(input: {
  language: string;
  title: string;
  body: string;
  /** Server-known Location names (most specific first) for place organize. */
  candidatePlaces?: string[];
}): Promise<SarvamCardResult | { error: string }> {
  const key = sarvamKey();
  if (!key) return { error: "missing SARVAM_API_KEY" };

  const lang = (input.language || "en").toLowerCase();
  const langName = LANG_LABEL[lang] || "English";
  const title = scrubSourceText(input.title || "").slice(0, TITLE_CHAR_CAP);
  const candidates = (input.candidatePlaces ?? [])
    .map((p) => scrubSourceText(String(p ?? "")).trim())
    .filter((p) => p.length >= 2)
    .slice(0, CANDIDATE_PLACE_CAP);
  const source = packExcerpt(input.body || "", sourceCharCap(), candidates, title);
  if (!source && !title) return { error: "empty source text" };

  const maxChars = MAX_CARD_GRAPHEMES;
  // Compact user message — every char is uncached input (₹10/1M). No recent-headline dump.
  const placesLine = candidates.length
    ? `Places: ${candidates.join(" | ")}\n`
    : "Places: none\n";

  const callOnce = async (
    articleText: string,
  ): Promise<SarvamCardResult | { error: string; empty?: boolean; thin?: boolean }> => {
    const userMsg =
      `Lang: ${langName}\n` +
      placesLine +
      `Title: ${title || "(none)"}\n` +
      `Article: ${articleText || title}`;
    const post = async (reasoningEffort: "none" | null) => {
      const ac = new AbortController();
      const timer = setTimeout(() => ac.abort(), SARVAM_FETCH_MS);
      try {
        return await fetch(SARVAM_CHAT_URL, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "api-subscription-key": key,
          },
          signal: ac.signal,
          body: JSON.stringify({
            model: summarizeModel(),
            temperature: 0.15,
            max_tokens: MAX_OUT_TOKENS,
            // Thinking ON by default on sarvam-105b and bills as output — keep off.
            reasoning_effort: reasoningEffort,
            response_format: { type: "json_object" },
            messages: [
              { role: "system", content: SYSTEM_PROMPT },
              { role: "user", content: userMsg },
            ],
          }),
        });
      } finally {
        clearTimeout(timer);
      }
    };
    try {
      let res = await post("none");
      // Older/edge API builds may reject "none" — fall back to null once.
      if (res.status === 400) {
        const probe = (await res.clone().json().catch(() => ({}))) as SarvamChatResponse;
        const detail = JSON.stringify(probe.error || probe).toLowerCase();
        if (detail.includes("reasoning")) {
          res = await post(null);
        }
      }
      const json = (await res.json().catch(() => ({}))) as SarvamChatResponse;
      if (!res.ok) {
        const detail = JSON.stringify(json.error || json).slice(0, 200);
        console.error("[sarvam] summarize failed", res.status, detail);
        return { error: `sarvam http ${res.status}` };
      }
      const choice = json.choices?.[0];
      const content = (choice?.message?.content || "").trim();
      const parsed = extractJsonObject(content);
      const rawHeadline = stripMixedScriptClutter(
        repairIndicOrthography(scrubSourceText(parsed?.headline || "")),
        lang,
      ).slice(0, 120);
      const rawBody = stripMixedScriptClutter(
        repairIndicOrthography(scrubSourceText(parsed?.body || "")),
        lang,
      );
      if (!rawHeadline || !rawBody) {
        const finish = choice?.finish_reason || "?";
        const hadReasoning = Boolean(choice?.message?.reasoning_content);
        console.error(
          "[sarvam] summarize returned unusable JSON",
          `finish=${finish}`,
          hadReasoning ? "had_reasoning=1" : "had_reasoning=0",
          content.slice(0, 200) || "(empty content)",
        );
        return { error: "sarvam unusable JSON", empty: !content };
      }
      const { headline, body } = fitCardEdition(rawHeadline, rawBody, {
        maxWords: MAX_CARD_WORDS,
        maxGraphemes: maxChars,
        language: lang,
      });
      if (isThinCard(headline, body)) {
        console.error(
          "[sarvam] thin card rejected",
          `h_words=${whitespaceWords(headline)} b_words=${whitespaceWords(body)}`,
          headline.slice(0, 40),
        );
        return { error: "sarvam thin card", thin: true };
      }
      const places = normalizePlaces(parsed?.places, candidates);
      const sourceBlob = `${title}\n${articleText}`;
      const placeNorm = normalizePrimaryPlace(
        parsed?.primaryPlace,
        places,
        candidates,
        sourceBlob,
      );
      const primaryPlace = placeNorm.primaryPlace;
      let national = placeNorm.national;
      const modelNational = parsed?.national === true || parsed?.national === "true";
      if (primaryPlace) {
        national = false;
        if (!places.some((p) => p.toLowerCase() === primaryPlace.toLowerCase())) {
          places.unshift(primaryPlace);
        }
      } else if (modelNational) {
        national = true;
      }
      const fabricated = parsed?.fabricated === true || parsed?.fabricated === "true";
      return {
        headline,
        body,
        places: places.slice(0, 3),
        primaryPlace,
        national,
        duplicate: false,
        fabricated,
      };
    } catch (e) {
      const aborted = e instanceof Error && e.name === "AbortError";
      console.error("[sarvam] summarize network error", aborted ? "timeout" : e);
      return { error: aborted ? "sarvam timeout" : "sarvam network error" };
    }
  };

  const finishWithSalvage = (reason: string): SarvamCardResult | { error: string } => {
    const salvaged = salvageCardFromSource({
      language: lang,
      title,
      body: input.body || "",
      candidates,
    });
    if (salvaged) {
      console.info(`[sarvam] salvaged thin/empty via local_fit (${reason})`);
      return {
        headline: salvaged.headline,
        body: salvaged.body,
        places: [],
        primaryPlace: null,
        national: true,
        duplicate: false,
        fabricated: false,
      };
    }
    return { error: reason };
  };

  const first = await callOnce(source || title);
  if (!("error" in first)) return first;

  // Thin stub → free local salvage (no second Sarvam bill).
  if ("thin" in first && first.thin) {
    return finishWithSalvage(first.error);
  }

  // One paid retry only on empty content, with a shorter excerpt.
  if (first.empty && (source || "").length > 700) {
    const shorter = packExcerpt(input.body || "", Math.min(700, sourceCharCap()), candidates, title);
    const second = await callOnce(shorter || title);
    if (!("error" in second)) return second;
    if ("thin" in second && second.thin) {
      return finishWithSalvage(second.error);
    }
    return finishWithSalvage(second.error);
  }
  return { error: first.error };
}

/**
 * Free path: short native RSS that already fits a complete card — skip Sarvam ₹.
 * Conservative gates so we don't publish thin or wrong-script cards.
 */
function tryLocalCardFit(input: {
  language: string;
  title: string;
  body: string;
}): PunchySummary | null {
  const language = (input.language || "en").toLowerCase();
  const title = scrubSourceText(input.title || "");
  const body = scrubSourceText(input.body || "");
  if (!title || body.length < 80) return null;
  // Only skip API when source is already compact (otherwise Sarvam adds value).
  if (body.length > 520) return null;

  const { headline, body: cardBody } = fitCardEdition(title, body, {
    maxWords: MAX_CARD_WORDS,
    maxGraphemes: MAX_CARD_GRAPHEMES,
    language,
  });
  if (!headline || !cardBody) return null;
  if (!isNativeCard(language, headline, cardBody)) return null;
  if (isThinCard(headline, cardBody)) return null;
  if (graphemeLength(headline) < 28) return null;
  if (graphemeLength(cardBody) < 70) return null;
  const combined = combinedGraphemeLength(headline, cardBody);
  // Enough meaning for a card, within hard cap.
  if (combined < 180 || combined > MAX_CARD_GRAPHEMES) return null;

  return {
    headline,
    body: cardBody,
    places: [],
    primaryPlace: null,
    national: true,
    duplicate: false,
    fabricated: false,
    category: null,
    method: "local_fit",
  };
}

/**
 * Punchy same-language Infacts card.
 * Prefer free local_fit for short complete native copy; else one Sarvam call.
 * Body full-stop sealed in fitCardEdition (no extra API); headline not force-punctuated.
 */
export async function buildPunchySummary(input: {
  language: string;
  title: string;
  body: string;
  summary?: string;
  /** Server Location names to steer Sarvam primaryPlace (most specific first). */
  candidatePlaces?: string[];
}): Promise<PunchySummaryResult> {
  const language = (input.language || "en").toLowerCase();
  const body = input.body || input.summary || "";

  const local = tryLocalCardFit({ language, title: input.title, body });
  if (local) {
    console.info(
      `[summarize] local_fit lang=${language} chars=${combinedGraphemeLength(local.headline, local.body)}`,
    );
    return { ok: true, summary: local };
  }

  const ai = await summarizeWithSarvam({
    language,
    title: input.title,
    body,
    candidatePlaces: input.candidatePlaces,
  });
  if ("error" in ai) {
    return { ok: false, reason: ai.error };
  }
  return {
    ok: true,
    summary: {
      headline: ai.headline,
      body: ai.body,
      places: ai.places,
      primaryPlace: ai.primaryPlace,
      national: ai.national,
      duplicate: false,
      fabricated: ai.fabricated,
      category: null,
      method: "sarvam_v1",
    },
  };
}
