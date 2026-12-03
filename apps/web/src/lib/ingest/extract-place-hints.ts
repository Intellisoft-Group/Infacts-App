import { prisma } from "../prisma";
import { ancestorsOf, descendantIds, isNearPlaceName, normalizePlaceKey } from "../locations";

type NameRow = {
  name: string;
  nameTe: string | null;
  nameHi: string | null;
  nameTa: string | null;
  nameKn: string | null;
  level: string;
  id: string;
  parentId: string | null;
};

const nameSelect = {
  id: true,
  name: true,
  nameTe: true,
  nameHi: true,
  nameTa: true,
  nameKn: true,
  level: true,
  parentId: true,
} as const;

function aliases(row: NameRow) {
  return [row.name, row.nameTe, row.nameHi, row.nameTa, row.nameKn].filter(Boolean) as string[];
}

function isLatinAlias(alias: string) {
  return /^[a-z0-9\s.'-]+$/i.test(alias);
}

function pushMatches(text: string, rows: NameRow[], out: string[], cap: number) {
  // Longer names first so "Uttar Pradesh" wins over "Pradesh".
  const scored = rows
    .flatMap((row) =>
      aliases(row).map((alias) => ({
        alias,
        len: alias.length,
      })),
    )
    .filter((a) => a.len >= 3)
    .sort((a, b) => b.len - a.len);

  for (const { alias } of scored) {
    if (out.length >= cap) break;
    const needle = alias.toLowerCase();
    if (!text.includes(needle)) continue;
    // Latin: word-boundary guard. Indic scripts: substring is enough.
    if (isLatinAlias(alias)) {
      const re = new RegExp(`(?:^|[^a-z0-9])${escapeRe(needle)}(?:$|[^a-z0-9])`, "i");
      if (!re.test(text)) continue;
    }
    if (!out.some((h) => h.toLowerCase() === needle)) out.push(alias);
  }
}

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function pushUnderIds(text: string, ids: string[], out: string[], cap: number) {
  if (!ids.length || out.length >= cap) return;
  const under = (await prisma.location.findMany({
    where: {
      id: { in: ids },
      level: { in: ["LOCALITY", "MANDAL", "DISTRICT"] },
    },
    select: nameSelect,
    take: 4000,
  })) as NameRow[];
  const byLevel = {
    LOCALITY: under.filter((r) => r.level === "LOCALITY"),
    MANDAL: under.filter((r) => r.level === "MANDAL"),
    DISTRICT: under.filter((r) => r.level === "DISTRICT"),
  };
  pushMatches(text, byLevel.LOCALITY, out, cap);
  pushMatches(text, byLevel.MANDAL, out, cap);
  pushMatches(text, byLevel.DISTRICT, out, cap);
}

/**
 * Expand Latin Sarvam place names to canonical DB locality/district names via fuzzy keys.
 */
async function expandLatinHints(hints: string[], stateIds: string[], cap: number): Promise<string[]> {
  const latin = hints.filter((h) => isLatinAlias(h) && normalizePlaceKey(h).length >= 3);
  if (!latin.length || !stateIds.length) return [];

  const idSets = await Promise.all(stateIds.map((id) => descendantIds(id, 2500)));
  const ids = [...new Set(idSets.flat())];
  if (!ids.length) return [];

  const rows = (await prisma.location.findMany({
    where: {
      id: { in: ids },
      level: { in: ["LOCALITY", "DISTRICT", "MANDAL"] },
    },
    select: nameSelect,
    take: 5000,
  })) as NameRow[];

  const out: string[] = [];
  for (const hint of latin) {
    if (out.length >= cap) break;
    const hintKey = normalizePlaceKey(hint);
    if (!hintKey) continue;
    let best: { name: string; score: number } | null = null;
    for (const row of rows) {
      for (const alias of aliases(row)) {
        const key = normalizePlaceKey(alias);
        if (!key) continue;
        let score = 0;
        if (key === hintKey) score = 100;
        else if (isNearPlaceName(key, hintKey)) score = 80;
        else if (key.includes(hintKey) || hintKey.includes(key)) score = 60;
        if (score < 60) continue;
        if (!best || score > best.score) best = { name: row.name, score };
      }
    }
    if (best && !out.some((h) => h.toLowerCase() === best!.name.toLowerCase())) {
      out.push(best.name);
    }
  }
  return out;
}

/**
 * Staged place-name scan against our Location tree.
 * Returns most-specific first: LOCALITY/MANDAL/DISTRICT, then STATE.
 * States (or feed scopeLocationId) scope descendants when present.
 */
export async function extractPlaceHints(
  title: string,
  body: string,
  cap = 5,
  extraHints: string[] = [],
  scopeLocationId?: string | null,
): Promise<string[]> {
  const text = `${title}\n${body}\n${extraHints.join("\n")}`.toLowerCase();
  if (text.trim().length < 3) return [];

  const out: string[] = [];
  const stateNames: string[] = [];

  const states = (await prisma.location.findMany({
    where: { level: "STATE" },
    select: nameSelect,
  })) as NameRow[];
  // Collect state hits for scoping; append to output only after local places.
  pushMatches(text, states, stateNames, Math.min(cap, 4));

  const matchedStateIds = states
    .filter((s) => aliases(s).some((a) => a.length >= 3 && text.includes(a.toLowerCase())))
    .map((s) => s.id)
    .slice(0, 3);

  // Also treat path/Sarvam English state names that didn't substring-match Indic aliases.
  for (const h of extraHints) {
    const key = normalizePlaceKey(h);
    if (!key) continue;
    for (const s of states) {
      if (matchedStateIds.includes(s.id)) continue;
      if (aliases(s).some((a) => normalizePlaceKey(a) === key || isNearPlaceName(normalizePlaceKey(a), key))) {
        matchedStateIds.push(s.id);
      }
    }
  }

  // Feed HQ → state (or district) for district-first scan — never load whole-state localities up front.
  let feedDistrictId: string | null = null;
  if (!matchedStateIds.length && scopeLocationId) {
    try {
      const chain = await ancestorsOf(scopeLocationId);
      const state = chain.find((r) => r.level === "STATE");
      const district = chain.find((r) => r.level === "DISTRICT");
      if (state) matchedStateIds.push(state.id);
      if (district) feedDistrictId = district.id;
      else if (!state) matchedStateIds.push(scopeLocationId);
    } catch {
      /* ignore bad scope */
    }
  }

  // District-first, then LOCALITY/MANDAL only under matched districts (keeps ingest fast).
  if (out.length < cap) {
    let districts: NameRow[] = [];
    if (matchedStateIds.length) {
      const idSets = await Promise.all(matchedStateIds.slice(0, 3).map((id) => descendantIds(id, 400)));
      const underState = [...new Set(idSets.flat())];
      districts = (await prisma.location.findMany({
        where: { id: { in: underState }, level: "DISTRICT" },
        select: nameSelect,
        take: 200,
      })) as NameRow[];
      // Direct children often are districts.
      if (!districts.length) {
        districts = (await prisma.location.findMany({
          where: { parentId: { in: matchedStateIds }, level: "DISTRICT" },
          select: nameSelect,
          take: 200,
        })) as NameRow[];
      }
    } else {
      districts = (await prisma.location.findMany({
        where: { level: "DISTRICT" },
        select: nameSelect,
        take: 800,
        orderBy: { name: "asc" },
      })) as NameRow[];
    }

    const districtHits: NameRow[] = [];
    const tmp: string[] = [];
    pushMatches(text, districts, tmp, Math.min(cap, 6));
    for (const name of tmp) {
      const row = districts.find((d) =>
        aliases(d).some((a) => a.toLowerCase() === name.toLowerCase()),
      );
      if (row && !districtHits.some((h) => h.id === row.id)) districtHits.push(row);
    }
    pushMatches(text, districtHits.length ? districtHits : districts, out, cap);

    // Prefer text-matched districts; else feed district only (never whole-state locality BFS).
    const expandIds = (
      districtHits.length
        ? districtHits
        : feedDistrictId
          ? [{ id: feedDistrictId }]
          : []
    )
      .slice(0, 3)
      .map((d) => d.id);
    if (out.length < cap && expandIds.length) {
      const idSets = await Promise.all(expandIds.map((id) => descendantIds(id, 600)));
      const ids = [...new Set(idSets.flat())];
      await pushUnderIds(text, ids, out, cap);
    }
  }

  if (out.length < cap && matchedStateIds.length && extraHints.length) {
    const expanded = await expandLatinHints(extraHints, matchedStateIds.slice(0, 3), cap - out.length);
    for (const e of expanded) {
      if (!out.some((h) => h.toLowerCase() === e.toLowerCase())) out.push(e);
    }
  }

  for (const s of stateNames) {
    if (out.length >= cap) break;
    if (!out.some((h) => h.toLowerCase() === s.toLowerCase())) out.push(s);
  }

  return out.slice(0, cap);
}
