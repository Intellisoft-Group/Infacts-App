import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";

const MAX_DEPTH = 8;
const MAX_DESCENDANTS = 2000;

/** Chain from the node up to the root: [node, parent, grandparent, ...]. */
export async function ancestorsOf(locationId: string) {
  const chain: { id: string; name: string; nameTe: string | null; nameHi: string | null; nameTa: string | null; level: string; parentId: string | null }[] = [];
  const seen = new Set<string>();
  let cursor: string | null = locationId;
  while (cursor && chain.length < MAX_DEPTH && !seen.has(cursor)) {
    seen.add(cursor);
    const row: (typeof chain)[number] | null = await prisma.location.findUnique({
      where: { id: cursor },
      select: { id: true, name: true, nameTe: true, nameHi: true, nameTa: true, level: true, parentId: true },
    });
    if (!row) break;
    chain.push(row);
    cursor = row.parentId;
  }
  return chain;
}

const NEWS_LEVELS = new Set(["STATE", "DISTRICT", "MANDAL", "LOCALITY", "TOWN"]);

/**
 * News places are State → District → Mandal → Town/Village (LOCALITY) only.
 * PINCODE is search/GPS lookup — walk up to the nearest news-level ancestor.
 */
export async function resolveNewsPlaceId(locationId: string | null | undefined): Promise<string | null> {
  if (!locationId) return null;
  const chain = await ancestorsOf(locationId);
  for (const row of chain) {
    if (NEWS_LEVELS.has(row.level)) return row.id;
  }
  return null;
}

/** All descendant ids of a location (BFS, excludes the node itself). */
export async function descendantIds(locationId: string, cap = MAX_DESCENDANTS) {
  const out: string[] = [];
  const seen = new Set<string>([locationId]);
  let frontier = [locationId];
  while (frontier.length && out.length < cap) {
    const rows = await prisma.location.findMany({
      where: { parentId: { in: frontier } },
      select: { id: true },
    });
    frontier = [];
    for (const r of rows) {
      if (seen.has(r.id)) continue;
      seen.add(r.id);
      out.push(r.id);
      frontier.push(r.id);
      if (out.length >= cap) break;
    }
  }
  return out;
}

/**
 * Reader visibility:
 * - No place: NATIONAL + place-less stories.
 * - With place: that place tree (exact / ancestors / descendants) OR reach=NATIONAL.
 *   Ranking: exact → reverse tree (mandal → district → state) → NATIONAL.
 *   PINCODE ids are resolved to a news place before the walk.
 */
export async function reachWhereForReader(locationId?: string | null): Promise<Prisma.StoryWhereInput> {
  const national: Prisma.StoryWhereInput[] = [{ reach: "NATIONAL" }, { locationId: null }];
  const placeId = await resolveNewsPlaceId(locationId);
  if (!placeId) return { OR: national };
  const [ancestors, descendants] = await Promise.all([ancestorsOf(placeId), descendantIds(placeId)]);
  const newsAncestorIds = ancestors.filter((a) => a.level !== "PINCODE").map((a) => a.id);
  const relevantIds = [...new Set([placeId, ...newsAncestorIds, ...descendants])];
  return {
    OR: [{ locationId: { in: relevantIds } }, { reach: "NATIONAL" }],
  };
}

/**
 * Proximity map for reverse-tree ranking.
 * Chosen news place = 0; each ancestor hop (mandal → district → state) = 1…N; NATIONAL last.
 */
export async function proximityContext(locationId?: string | null) {
  const placeId = await resolveNewsPlaceId(locationId);
  if (!placeId) {
    return { scores: new Map<string, number>(), descendantSet: new Set<string>() };
  }
  const [ancestors, descendants] = await Promise.all([ancestorsOf(placeId), descendantIds(placeId)]);
  const scores = new Map<string, number>();
  // ancestorsOf is [node, parent, …] — skip PINCODE hops if any slipped in.
  let hop = 0;
  for (const a of ancestors) {
    if (a.level === "PINCODE") continue;
    scores.set(a.id, hop);
    hop += 1;
  }
  // Descendants may include PINCODE children — feed ranking ignores them via story locationIds being news places.
  return { scores, descendantSet: new Set(descendants) };
}

export type ProximityTier = "local" | "area" | "state" | "national";

/**
 * Score a story relative to the reader (lower = closer).
 * Exact place = 0; each reverse-tree ancestor hop = 1…N; descendants = 0.5;
 * national / unknown = last (after state).
 */
export function proximityScore(
  storyLocationId: string | null | undefined,
  reach: string | null | undefined,
  scores: Map<string, number>,
  descendantSet: Set<string>
): number {
  if (!storyLocationId || reach === "NATIONAL") return 10;
  const exact = scores.get(storyLocationId);
  if (exact !== undefined) return exact;
  // Child towns are nearby but must not outrank the reader's chosen place.
  if (descendantSet.has(storyLocationId)) return 0.5;
  return 10;
}

export function proximityTier(score: number): ProximityTier {
  if (score <= 0) return "local";
  if (score <= 0.5) return "local";
  // Hop 1–2 typically mandal/district (or district/state when no mandal).
  if (score <= 2) return "area";
  if (score <= 4) return "state";
  return "national";
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number) {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(lat2 - lat1);
  const dLng = rad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

const VOWELS = new Set(["a", "e", "i", "o", "u"]);

/** Collapse spelling / suffix variants so the same town is one searchable key. */
export function normalizePlaceKey(name: string): string {
  return name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "")
    .replace(
      /(village|town|nagar|colony|peta|palle|puram|pet|mandal|municipality|corporation|corp|city|urban|rural)$/g,
      ""
    );
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 0; i < a.length; i++) {
    let prev = i + 1;
    for (let j = 0; j < b.length; j++) {
      const cur = a[i] === b[j] ? row[j]! : Math.min(row[j]!, row[j + 1]!, prev) + 1;
      row[j] = prev;
      prev = cur;
    }
    row[b.length] = prev;
  }
  return row[b.length]!;
}

/** Single-char difference that is only a vowel swap (Bestavar**i** / Bestavar**a**). */
function isVowelSwap(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = -1;
  for (let i = 0; i < a.length; i++) {
    if (a[i] === b[i]) continue;
    if (diff >= 0) return false;
    diff = i;
  }
  if (diff < 0) return true;
  return VOWELS.has(a[diff]!) && VOWELS.has(b[diff]!);
}

/** True when two normalized names are the same place with alternate spelling. */
export function isNearPlaceName(a: string, b: string): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  if (isVowelSwap(a, b)) return true;
  if (a.includes(b) || b.includes(a)) return Math.abs(a.length - b.length) <= 3;
  const d = levenshtein(a, b);
  const max = Math.max(a.length, b.length);
  if (max <= 4) return d <= 1;
  if (max <= 8) return d <= 2;
  // Slightly looser for longer Indic place stems (e.g. Bestavaripeta variants).
  if (max <= 12) return d <= 2;
  return d / max <= 0.25;
}

export type DedupeLoc = {
  id: string;
  name: string;
  parentId: string | null;
  level: string;
  /** Same district ancestor — used to collapse sibling-mandal spelling variants. */
  districtId?: string | null;
};

function sameTownScope(a: DedupeLoc, b: DedupeLoc): boolean {
  if ((a.parentId ?? null) === (b.parentId ?? null)) return true;
  const da = a.districtId ?? null;
  const db = b.districtId ?? null;
  return !!da && !!db && da === db;
}

/**
 * Keep one LOCALITY per spelling cluster (same parent, or same district when provided).
 * Non-LOCALITY rows are left as-is.
 */
export function dedupePlaceRows<T extends DedupeLoc>(rows: T[]): T[] {
  const out: T[] = [];
  for (const row of rows) {
    if (row.level !== "LOCALITY") {
      out.push(row);
      continue;
    }
    const key = normalizePlaceKey(row.name);
    if (!key) {
      out.push(row);
      continue;
    }
    const idx = out.findIndex((existing) => {
      if (existing.level !== "LOCALITY") return false;
      if (!sameTownScope(existing, row)) return false;
      return isNearPlaceName(normalizePlaceKey(existing.name), key);
    });
    if (idx < 0) {
      out.push(row);
      continue;
    }
    const kept = out[idx]!;
    if (preferTownDisplayName(row.name, kept.name) === row.name) out[idx] = row;
  }
  return out;
}

/** Pick canonical LOCALITY display name among near-duplicates. */
export function preferTownDisplayName(a: string, b: string): string {
  const clean = (n: string) =>
    n
      .replace(/\s+(Village|Town|Nagar|Colony|Municipality|Corporation|City)\s*$/i, "")
      .trim();
  const score = (n: string) => {
    let s = 0;
    // Prefer official-looking "…ipeta" over "…apeta" (Bestavaripeta vs Bestavarapeta).
    if (/ipeta$/i.test(n) || /ipet$/i.test(n)) s += 3;
    if (/apeta$/i.test(n) || /apet$/i.test(n)) s -= 2;
    if (!/\s/.test(n)) s += 1;
    if (!/(village|town|nagar)$/i.test(n)) s += 1;
    return s;
  };
  const ca = clean(a);
  const cb = clean(b);
  const sa = score(ca);
  const sb = score(cb);
  if (sa !== sb) return sa > sb ? a : b;
  if (ca.length !== cb.length) return ca.length <= cb.length ? a : b;
  return a.localeCompare(b) <= 0 ? a : b;
}

/** Walk breadcrumb parents to the DISTRICT id when present. */
export function districtIdFromParents(
  parent?: { id: string; level: string; parent?: { id: string; level: string; parent?: { id: string; level: string } | null } | null } | null
): string | null {
  let p = parent as { id: string; level: string; parent?: unknown } | null | undefined;
  while (p) {
    if (p.level === "DISTRICT") return p.id;
    p = p.parent as typeof p;
  }
  return null;
}
