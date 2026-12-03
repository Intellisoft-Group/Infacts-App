import { prisma } from "../prisma";
import { ancestorsOf, descendantIds, isNearPlaceName, normalizePlaceKey } from "../locations";

export type PlaceResolveResult = {
  locationId: string | null;
  reach: "LOCAL" | "DISTRICT" | "STATE" | "NATIONAL";
  confidence: number;
  matchedName: string | null;
  reason: string;
};

/** Specificity: LOCALITY/PINCODE highest → STATE lowest. */
export const LEVEL_SCORE: Record<string, number> = {
  LOCALITY: 4,
  PINCODE: 4,
  MANDAL: 3,
  DISTRICT: 2,
  STATE: 1,
};

export function reachForLevel(level: string | undefined, national: boolean): PlaceResolveResult["reach"] {
  if (national || !level) return "NATIONAL";
  if (level === "STATE") return "STATE";
  if (level === "DISTRICT") return "DISTRICT";
  return "LOCAL";
}

type LocRow = {
  id: string;
  name: string;
  nameTe: string | null;
  nameHi: string | null;
  nameTa: string | null;
  nameKn: string | null;
  level: string;
  parentId: string | null;
};

function aliases(row: LocRow) {
  return [row.name, row.nameTe, row.nameHi, row.nameTa, row.nameKn].filter(Boolean) as string[];
}

/** NFC + lower for Indic / mixed script compare (Latin normalizePlaceKey zeroes non-ASCII). */
function unicodePlaceKey(name: string): string {
  return name.normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();
}

function hasNonLatinScript(s: string): boolean {
  return /[^\u0000-\u007f]/.test(s);
}

function scoreMatch(hint: string, row: LocRow): number {
  const levelBonus = LEVEL_SCORE[row.level] ?? 0;
  let best = 0;

  const hintKey = normalizePlaceKey(hint);
  if (hintKey) {
    for (const alias of aliases(row)) {
      const key = normalizePlaceKey(alias);
      if (!key) continue;
      if (key === hintKey) best = Math.max(best, 100 + levelBonus);
      else if (isNearPlaceName(key, hintKey)) best = Math.max(best, 80 + levelBonus);
      else if (key.includes(hintKey) || hintKey.includes(key)) best = Math.max(best, 60 + levelBonus);
    }
  }

  // Telugu/Hindi/etc. hints: match raw script aliases (nameTe/nameHi/…).
  if (hasNonLatinScript(hint) || !hintKey) {
    const hintU = unicodePlaceKey(hint);
    if (hintU.length >= 2) {
      for (const alias of aliases(row)) {
        if (!hasNonLatinScript(alias) && hintKey) continue;
        const aliasU = unicodePlaceKey(alias);
        if (!aliasU || aliasU.length < 2) continue;
        if (aliasU === hintU) best = Math.max(best, 100 + levelBonus);
        else if (aliasU.includes(hintU) || hintU.includes(aliasU)) {
          // Require meaningful overlap so single-character Indic noise does not pin.
          if (Math.min(aliasU.length, hintU.length) >= 2) {
            best = Math.max(best, 80 + levelBonus);
          }
        }
      }
    }
  }

  return best;
}

function isLocalish(level: string) {
  return level === "LOCALITY" || level === "MANDAL" || level === "PINCODE" || level === "DISTRICT";
}

/** Resolve place-hint strings to a unique Infacts Location id. */
export async function resolvePlaceHints(input: {
  hints: string[];
  /** Boosted when scoring (Sarvam primaryPlace / most specific city). */
  primaryPlace?: string | null;
  national?: boolean;
  feedLocationId?: string | null;
}): Promise<PlaceResolveResult> {
  // Soft national is handled by caller: only hard-skip when national AND no hints.
  if (input.national && !(input.hints?.length > 0)) {
    return { locationId: null, reach: "NATIONAL", confidence: 0.9, matchedName: null, reason: "national_flag" };
  }

  const primary = (input.primaryPlace || "").trim();
  const hints = [
    ...new Set(
      [primary, ...input.hints].map((h) => h.trim()).filter((h) => h.length >= 2),
    ),
  ];
  // Never invent feed HQ as the story place — honest NATIONAL / unresolved instead.
  if (!hints.length) {
    return { locationId: null, reach: "NATIONAL", confidence: 0.35, matchedName: null, reason: "no_place_hints" };
  }

  let scopeIds: Set<string> | null = null;
  if (input.feedLocationId) {
    const [anc, desc] = await Promise.all([ancestorsOf(input.feedLocationId), descendantIds(input.feedLocationId)]);
    scopeIds = new Set([input.feedLocationId, ...anc.map((a) => a.id), ...desc]);
  }

  const locations = (await prisma.location.findMany({
    where: { level: { in: ["LOCALITY", "MANDAL", "DISTRICT", "STATE", "PINCODE"] } },
    select: { id: true, name: true, nameTe: true, nameHi: true, nameTa: true, nameKn: true, level: true, parentId: true },
  })) as LocRow[];

  const primaryKey = primary ? normalizePlaceKey(primary) : "";
  /** When raw scores are within this band, prefer more specific level before feed scope. */
  const CLOSE_BAND = 20;
  type Cand = { row: LocRow; score: number; hint: string; inScope: boolean };
  const cands: Cand[] = [];
  for (const hint of hints) {
    const isPrimary =
      !!primaryKey &&
      (normalizePlaceKey(hint) === primaryKey || hint.toLowerCase() === primary.toLowerCase());
    for (const row of locations) {
      let score = scoreMatch(hint, row);
      // Weak STATE-only substring matches are too coarse for card pins.
      if (row.level === "STATE" && score < 80 && !isPrimary) continue;
      if (score < 60) continue;
      // Strong boost for Sarvam primaryPlace so the story's place wins over URL state.
      if (isPrimary) score += 35;
      const inScope = !scopeIds || scopeIds.has(row.id);
      // Keep feed-scope out of the numeric score so specificity wins on close ties.
      cands.push({ row, score, hint, inScope });
    }
  }

  if (!cands.length) {
    if (input.national) {
      return { locationId: null, reach: "NATIONAL", confidence: 0.85, matchedName: null, reason: "national_flag" };
    }
    return { locationId: null, reach: "NATIONAL", confidence: 0.3, matchedName: null, reason: "unresolved_hints" };
  }

  // Prefer feed-scope candidates when any in-scope match is strong enough.
  let pool = cands;
  if (scopeIds) {
    const inScopeStrong = cands.filter((c) => c.inScope && c.score >= 60);
    if (inScopeStrong.length) pool = inScopeStrong;
  }

  // Prefer most specific place when scores are competitive (LOCALITY > MANDAL > DISTRICT > STATE),
  // before feed-scope / views as a tie-break.
  pool.sort((a, b) => {
    const scoreDiff = b.score - a.score;
    if (Math.abs(scoreDiff) <= CLOSE_BAND) {
      const levelDiff = (LEVEL_SCORE[b.row.level] ?? 0) - (LEVEL_SCORE[a.row.level] ?? 0);
      if (levelDiff !== 0) return levelDiff;
      const scopeDiff = Number(b.inScope) - Number(a.inScope);
      if (scopeDiff !== 0) return scopeDiff;
    }
    return (
      scoreDiff ||
      (LEVEL_SCORE[b.row.level] ?? 0) - (LEVEL_SCORE[a.row.level] ?? 0) ||
      Number(b.inScope) - Number(a.inScope)
    );
  });

  let top = pool[0]!;

  // Never keep URL/state-only winner when a LOCALITY/MANDAL/DISTRICT scored ≥ 60.
  if (top.row.level === "STATE") {
    const local = pool
      .filter((c) => isLocalish(c.row.level) && c.score >= 60)
      .sort(
        (a, b) =>
          (LEVEL_SCORE[b.row.level] ?? 0) - (LEVEL_SCORE[a.row.level] ?? 0) || b.score - a.score,
      )[0];
    if (local) top = local;
  }

  // Prefer a strong localish primary match even if a STATE scored slightly higher.
  if (primaryKey && !isLocalish(top.row.level)) {
    const primaryLocal = pool
      .filter(
        (c) =>
          isLocalish(c.row.level) &&
          c.score >= 80 &&
          (normalizePlaceKey(c.hint) === primaryKey ||
            normalizePlaceKey(c.row.name) === primaryKey),
      )
      .sort((a, b) => b.score - a.score || (LEVEL_SCORE[b.row.level] ?? 0) - (LEVEL_SCORE[a.row.level] ?? 0))[0];
    if (primaryLocal) top = primaryLocal;
  }

  const tied = pool.filter(
    (c) =>
      c.row.id !== top.row.id &&
      c.score === top.score &&
      c.row.level === top.row.level,
  );
  // Break same-level ties with feed scope before declaring ambiguous.
  if (tied.length) {
    const scoped = [top, ...tied].filter((c) => c.inScope);
    if (scoped.length === 1) {
      top = scoped[0]!;
    } else if (scoped.length === 0 || scoped.length > 1) {
      // Still ambiguous at same level.
      return { locationId: null, reach: "NATIONAL", confidence: 0.25, matchedName: null, reason: "ambiguous_match" };
    }
  }

  return {
    locationId: top.row.id,
    reach: reachForLevel(top.row.level, false),
    confidence: Math.min(0.98, top.score / 120),
    matchedName: top.row.name,
    reason: `matched:${top.hint}`,
  };
}
