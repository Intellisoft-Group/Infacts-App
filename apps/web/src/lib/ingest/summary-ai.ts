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
  category: string | null;
  method: "sarvam_v1";
};

export type PunchySummaryResult =
  | { ok: true; summary: PunchySummary }
  | { ok: false; reason: string };

const SARVAM_CHAT_URL = "https://api.sarvam.ai/v1/chat/completions";

/** Multi-para article excerpt for summarization (default 5k; env SARVAM_SOURCE_CHAR_CAP). */
function sourceCharCap() {
  const raw = Number(process.env.SARVAM_SOURCE_CHAR_CAP || 5000);
  if (!Number.isFinite(raw) || raw <= 0) return 5000;
  return Math.min(8000, Math.floor(raw));
}
const TITLE_CHAR_CAP = 160;
/**
 * Visible JSON for Indic cards + places[] needs room; with reasoning ON by default on
 * sarvam-105b, a low cap is entirely eaten by reasoning_content → empty content.
 * We disable reasoning and keep a modest visible budget.
 */
const MAX_OUT_TOKENS = 640;

const LANG_LABEL: Record<string, string> = {
  en: "English",
  te: "Telugu",
  hi: "Hindi",
  ta: "Tamil",
  kn: "Kannada",
};

type SarvamCardJson = {
  headline?: string;
  body?: string;
  places?: unknown;
  primaryPlace?: unknown;
  national?: unknown;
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

function normalizePlaces(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    const s = scrubSourceText(String(item ?? "")).trim();
    if (s.length < 2) continue;
    if (out.some((x) => x.toLowerCase() === s.toLowerCase())) continue;
    out.push(s.slice(0, 80));
    if (out.length >= 3) break;
  }
  return out;
}

function normalizePrimaryPlace(raw: unknown, places: string[]): string | null {
  const s = scrubSourceText(String(raw ?? "")).trim().slice(0, 80);
  if (s.length >= 2) return s;
  return places[0] ?? null;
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
};

/**
 * Compact Infacts card rewrite via Sarvam.
 * Short system + capped source = lower billing; still who/what/where in target language.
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
  const source = scrubSourceText(input.body || "").slice(0, sourceCharCap());
  const title = scrubSourceText(input.title || "").slice(0, TITLE_CHAR_CAP);
  if (!source && !title) return { error: "empty source text" };

  const candidates = (input.candidatePlaces ?? [])
    .map((p) => scrubSourceText(String(p ?? "")).trim())
    .filter((p) => p.length >= 2)
    .slice(0, 20);

  // Hard cap = graphemes (chars including spaces); soft word ceiling secondary.
  const maxChars = MAX_CARD_GRAPHEMES; // 400
  const aimChars = CARD_TARGET_GRAPHEMES_AIM;
  const minChars = CARD_TARGET_GRAPHEMES_MIN;
  const candidateRule = candidates.length
    ? `candidatePlaces (from our location tree, most specific first): ${JSON.stringify(candidates)}. ` +
      `Prefer primaryPlace from candidatePlaces when any fit the story. ` +
      `Choose the most specific match (town/village before mandal before district before state). `
    : `primaryPlace: the most specific place the story is about, or null. `;
  const system =
    `Infacts short-news editor. Reply ONLY valid JSON: ` +
    `{"headline":"...","body":"...","places":["..."],"primaryPlace":"...","national":false}. ` +
    `Language: ${langName} only. ` +
    `Input may be a long article excerpt — read it fully, then write a short card. ` +
    `headline: punchy complete thought, about 90-110 characters (fits ~3 card lines), no outlet name. ` +
    `body: complete sentences in one paragraph. Combined headline+body (including spaces) should be about ` +
    `${minChars}-${maxChars} characters — aim near ${aimChars}; never over ${maxChars}. ` +
    `Write so the card does not need truncation with "...". ` +
    `Cover who/what/where and why it matters; do not omit the main outcome. ` +
    `Plain sentences; facts only; keep names/places/numbers; no "read more". ` +
    `places: 0-3 place names (prefer candidatePlaces spellings when they fit). ` +
    candidateRule +
    `national: true only when no local place applies (India-wide); otherwise false.`;

  const user = `Title: ${title || "(none)"}\n\nArticle (excerpt):\n${source || title}`;

  const callOnce = async (): Promise<SarvamCardResult | { error: string; empty?: boolean }> => {
    try {
      const res = await fetch(SARVAM_CHAT_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "api-subscription-key": key,
        },
        body: JSON.stringify({
          model: summarizeModel(),
          temperature: 0.2,
          max_tokens: MAX_OUT_TOKENS,
          // Thinking is ON by default on sarvam-105b and counts against max_tokens.
          // Disable it so short card JSON is not truncated to empty content.
          reasoning_effort: null,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: system },
            { role: "user", content: user },
          ],
        }),
      });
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
      const places = normalizePlaces(parsed?.places);
      const primaryPlace = normalizePrimaryPlace(parsed?.primaryPlace, places);
      if (primaryPlace && !places.some((p) => p.toLowerCase() === primaryPlace.toLowerCase())) {
        places.unshift(primaryPlace);
      }
      const national = parsed?.national === true || parsed?.national === "true";
      return { headline, body, places: places.slice(0, 3), primaryPlace, national };
    } catch (e) {
      console.error("[sarvam] summarize network error", e);
      return { error: "sarvam network error" };
    }
  };

  const first = await callOnce();
  if (!("error" in first)) return first;
  // One retry when the model returned empty/truncated content.
  if (first.empty) {
    const second = await callOnce();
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
      category: null,
      method: "sarvam_v1",
    },
  };
}
