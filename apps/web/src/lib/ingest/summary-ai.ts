import {
  CARD_TARGET_GRAPHEMES_AIM,
  CARD_TARGET_GRAPHEMES_MIN,
  fitCardEdition,
  MAX_CARD_GRAPHEMES,
  MAX_CARD_WORDS,
} from "../card-budget";
import { scrubSourceText } from "./summary";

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
  method: "sarvam_v1";
};

export type PunchySummaryResult =
  | { ok: true; summary: PunchySummary }
  | { ok: false; reason: string };

const SARVAM_CHAT_URL = "https://api.sarvam.ai/v1/chat/completions";

/**
 * Article excerpt sent to Sarvam (default 1400).
 * Lead + place-bearing sentences are packed first — who/what/where at lower input cost.
 */
function sourceCharCap() {
  const raw = Number(process.env.SARVAM_SOURCE_CHAR_CAP || 1400);
  if (!Number.isFinite(raw) || raw <= 0) return 1400;
  return Math.min(8000, Math.floor(raw));
}
const TITLE_CHAR_CAP = 140;
/** Location names steered into Sarvam (organize still re-extracts server-side). */
const CANDIDATE_PLACE_CAP = 6;
/**
 * Card JSON is ~headline+body+places (~400 chars). Output is ₹25/1M — keep tight.
 * Reasoning stays off so this budget is visible content only.
 */
const MAX_OUT_TOKENS = 280;

/**
 * Static system prompt — keep unchanging so Sarvam can cache the prefix (₹0.25/1M).
 * Per-story language, candidates, title, and excerpt go in the user message.
 * Duplicate detection is local (pipeline) — not billed into this prompt.
 */
const SYSTEM_PROMPT =
  `Infacts card editor. Reply ONLY JSON: ` +
  `{"headline":"...","body":"...","places":["..."],"primaryPlace":"...","national":false,"fabricated":false}. ` +
  `Language = user Language only (native script when that language uses one). ` +
  `Facts only from Article — never invent people, quotes, numbers, places, or outcomes. ` +
  `Clear news card body: usually 2 short complete sentences — (1) who/what/where, (2) outcome / what changed. ` +
  `If space is tight, drop color/detail before dropping the outcome. End on a period/danda; never a hanging clause. ` +
  `Exact names/numbers; no outlet name, breaking, read-more, SEO fluff, or padding. ` +
  `headline: complete thought ~70-85 graphemes (prefer 2 lines; max 3). ` +
  `headline+body together ${CARD_TARGET_GRAPHEMES_MIN}-${MAX_CARD_GRAPHEMES} graphemes (aim ~${CARD_TARGET_GRAPHEMES_AIM}); never over ${MAX_CARD_GRAPHEMES}; no trailing "...". ` +
  `places: 0-3, most-specific first. Prefer exact spellings from candidatePlaces. ` +
  `primaryPlace: story's main place (locality>mandal>district>state). ` +
  `If any candidatePlaces name appears in Title/Article, primaryPlace MUST be that exact candidate (most specific). ` +
  `Do not invent places absent from Article/candidates. ` +
  `national: true only when no local/state place fits; else false and set primaryPlace. ` +
  `fabricated: true for fake/AI junk, rumor, or astrology filler; false for normal factual news.`;

/**
 * Pack lead sentences first; prefer ones with numbers or candidate place names.
 */
function packExcerpt(body: string, cap: number, candidates: string[]): string {
  const text = scrubSourceText(body || "").replace(/\s+/g, " ").trim();
  if (!text) return "";
  if (text.length <= cap) return text;

  const paras = text.split(/(?<=[.!?।॥])\s+/).filter(Boolean);
  const candLower = candidates.map((c) => c.toLowerCase()).filter((c) => c.length >= 2);

  const score = (p: string) => {
    const pl = p.toLowerCase();
    let s = 0;
    if (/\d/.test(p)) s += 2;
    for (const c of candLower) if (pl.includes(c)) s += 3;
    if (p.length >= 40 && p.length <= 220) s += 1;
    return s;
  };

  let lead = "";
  for (const p of paras) {
    const next = lead ? `${lead} ${p}` : p;
    const leadBudget = Math.floor(cap * 0.7);
    if (next.length > leadBudget && lead.length >= Math.min(320, Math.floor(cap * 0.35))) {
      break;
    }
    lead = next;
    if (lead.length >= leadBudget) break;
  }
  if (!lead) lead = text.slice(0, Math.floor(cap * 0.7));
  if (lead.length >= cap) return lead.slice(0, cap);

  const room = cap - lead.length - 1;
  if (room < 60) return lead.slice(0, cap);

  const leadLower = lead.toLowerCase();
  const ranked = paras
    .filter((p) => !lead.includes(p))
    .map((p) => ({ p, s: score(p) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s);

  let packed = lead;
  let added = 0;
  for (const { p } of ranked) {
    const pl = p.toLowerCase();
    const newPlace = candLower.some((c) => pl.includes(c) && !leadLower.includes(c));
    if (!newPlace && added >= 1 && !/\d/.test(p)) continue;
    const next = `${packed} ${p}`;
    if (next.length > cap) continue;
    packed = next;
    added += 1;
    if (added >= 2) break;
  }
  return packed.slice(0, cap);
}

const LANG_LABEL: Record<string, string> = {
  en: "English",
  te: "Telugu",
  hi: "Hindi",
};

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
  const source = packExcerpt(input.body || "", sourceCharCap(), candidates);
  if (!source && !title) return { error: "empty source text" };

  const maxChars = MAX_CARD_GRAPHEMES;
  // Compact user message — every char is uncached input (₹10/1M). No recent-headline dump.
  const candidateLine = candidates.length
    ? `candidates: ${candidates.join(" | ")}\n`
    : "candidates: none\n";

  const callOnce = async (
    articleText: string,
  ): Promise<SarvamCardResult | { error: string; empty?: boolean }> => {
    const userMsg =
      `Language: ${langName}\n` +
      candidateLine +
      `Title: ${title || "(none)"}\n` +
      `Article: ${articleText || title}`;
    const post = async (reasoningEffort: "none" | null) =>
      fetch(SARVAM_CHAT_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "api-subscription-key": key,
        },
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
      const rawHeadline = scrubSourceText(parsed?.headline || "").slice(0, 120);
      const rawBody = scrubSourceText(parsed?.body || "");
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
      });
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
      console.error("[sarvam] summarize network error", e);
      return { error: "sarvam network error" };
    }
  };

  const first = await callOnce(source || title);
  if (!("error" in first)) return first;
  // One retry only on empty content, with a shorter excerpt (avoid double full-price bill).
  if (first.empty && (source || "").length > 700) {
    const shorter = packExcerpt(input.body || "", Math.min(900, sourceCharCap()), candidates);
    const second = await callOnce(shorter || title);
    if (!("error" in second)) return second;
    return { error: second.error };
  }
  return { error: first.error };
}

/**
 * Punchy same-language Infacts card via Sarvam-105b only (no local/heuristic fallback).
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
  const ai = await summarizeWithSarvam({
    language,
    title: input.title,
    body: input.body || input.summary || "",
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
