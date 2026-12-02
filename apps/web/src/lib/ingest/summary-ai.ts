import { MAX_BODY_WORDS } from "../stories";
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

/** Lead of the article is enough for a 60-word card — cuts input tokens. */
const SOURCE_CHAR_CAP = 2800;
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

function words(text: string) {
  return text.trim().split(/\s+/).filter(Boolean);
}

function trimWords(text: string, limit: number) {
  const w = words(text);
  if (w.length <= limit) return text.trim();
  if (limit <= 0) return "";
  return `${w.slice(0, limit).join(" ").replace(/[,:;.\-–—|]+$/u, "")}.`;
}

/** Fit headline + body into a combined word budget (trim body first, then headline). */
function trimCombinedCard(headline: string, body: string, maxTotal: number): { headline: string; body: string } {
  let h = headline.trim();
  let b = body.trim();
  const maxHead = Math.min(12, Math.max(4, Math.floor(maxTotal * 0.25)));
  if (words(h).length > maxHead) h = trimWords(h, maxHead).replace(/\.$/, "");
  const bodyBudget = Math.max(8, maxTotal - words(h).length);
  if (words(b).length > bodyBudget) b = trimWords(b, bodyBudget);
  // Final safety if still over (edge cases).
  while (words(h).length + words(b).length > maxTotal && words(b).length > 8) {
    b = trimWords(b, words(b).length - 1);
  }
  while (words(h).length + words(b).length > maxTotal && words(h).length > 4) {
    h = trimWords(h, words(h).length - 1).replace(/\.$/, "");
  }
  return { headline: h, body: b };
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
}): Promise<SarvamCardResult | { error: string }> {
  const key = sarvamKey();
  if (!key) return { error: "missing SARVAM_API_KEY" };

  const lang = (input.language || "en").toLowerCase();
  const langName = LANG_LABEL[lang] || "English";
  const source = scrubSourceText(input.body || "").slice(0, SOURCE_CHAR_CAP);
  const title = scrubSourceText(input.title || "").slice(0, TITLE_CHAR_CAP);
  if (!source && !title) return { error: "empty source text" };

  // Combined headline+body hard max (whitespace words; spaces not counted).
  const maxTotal = MAX_BODY_WORDS; // 60
  const system =
    `Infacts short-news editor. Reply ONLY valid JSON: ` +
    `{"headline":"...","body":"...","places":["..."],"primaryPlace":"...","national":false}. ` +
    `Language: ${langName} only. ` +
    `headline: 6-12 whitespace words, punchy, no outlet name. ` +
    `body: one paragraph; headline+body together must be about ${maxTotal} whitespace words (never over ${maxTotal} combined; spaces do not count as words). ` +
    `who/what/where + why it matters; plain sentences; facts only; keep names/places/numbers; no "read more". ` +
    `places: 0-3 place names from the source (city/town/village/mandal/district/state as written). ` +
    `primaryPlace: the most specific place the story is about, or null. ` +
    `national: true only for India-wide / no local place; otherwise false.`;

  const user = `Title: ${title || "(none)"}\n\n${source || title}`;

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
      const { headline, body } = trimCombinedCard(rawHeadline, rawBody, maxTotal);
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
}): Promise<PunchySummaryResult> {
  const language = (input.language || "en").toLowerCase();
  const ai = await summarizeWithSarvam({
    language,
    title: input.title,
    body: input.body || input.summary || "",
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
