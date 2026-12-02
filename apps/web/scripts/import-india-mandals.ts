/**
 * Import LGD sub-districts as MANDAL under DISTRICT, then reparent every LOCALITY
 * so the news hierarchy is State → District → Mandal → Town/Village.
 *
 * PINCODE rows are left alone (search/GPS lookup only).
 *
 * Source: India Local Government Directory sub-district dump
 *   https://github.com/planemad/india-local-government-directory
 *
 * Usage:
 *   cd apps/web && npx tsx scripts/import-india-mandals.ts
 *   npx tsx scripts/import-india-mandals.ts --dry-run
 *   npx tsx scripts/import-india-mandals.ts --skip-reparent
 */
import { createWriteStream, existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import { dirname, join } from "path";
import { pipeline } from "stream/promises";
import { Readable } from "stream";
import { PrismaClient } from "@prisma/client";
import { isNearPlaceName, normalizePlaceKey } from "../src/lib/locations";
import { ensureFallbackMandal, placeCode } from "./_place-hierarchy";

const prisma = new PrismaClient();
const ROOT = join(__dirname, "..");
const CACHE = join(ROOT, "data", "cache");
const DRY = process.argv.includes("--dry-run");
const SKIP_REPARENT = process.argv.includes("--skip-reparent");

const SUBDISTRICT_URL =
  "https://raw.githubusercontent.com/planemad/india-local-government-directory/master/administrative/3-subdistrict.csv";

type SubRow = {
  stateName: string;
  districtName: string;
  subName: string;
  subCode: string;
};

function code(...parts: string[]) {
  return placeCode(...parts);
}

function normKey(s: string) {
  return normalizePlaceKey(s) || s.toLowerCase().replace(/[^a-z0-9]+/g, "");
}

async function download(url: string, dest: string) {
  mkdirSync(dirname(dest), { recursive: true });
  if (existsSync(dest) && readFileSync(dest).byteLength > 1000) {
    console.log("cache hit", dest);
    return;
  }
  console.log("download", url);
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`Failed ${url}: ${res.status}`);
  const file = createWriteStream(dest);
  // @ts-expect-error Node fetch ReadableStream
  await pipeline(Readable.fromWeb(res.body), file);
}

/** Minimal CSV parser (quoted fields, commas). */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else inQuotes = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
      continue;
    }
    if (ch === ",") {
      row.push(cell);
      cell = "";
      continue;
    }
    if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      cell = "";
      if (row.some((c) => c.trim())) rows.push(row);
      row = [];
      continue;
    }
    cell += ch;
  }
  if (cell.length || row.length) {
    row.push(cell);
    if (row.some((c) => c.trim())) rows.push(row);
  }
  return rows;
}

function loadSubdistricts(path: string): SubRow[] {
  const rows = parseCsv(readFileSync(path, "utf8"));
  if (rows.length < 2) throw new Error("empty subdistrict csv");
  const header = rows[0]!.map((h) => h.trim().toLowerCase());
  const iState = header.findIndex((h) => h.includes("state name"));
  const iDist = header.findIndex((h) => h.includes("district name"));
  const iSub = header.findIndex((h) => h.includes("sub-district name") || h === "subdistrict name");
  const iCode = header.findIndex((h) => h.includes("sub-district code") || h.includes("subdistrict code"));
  if (iState < 0 || iDist < 0 || iSub < 0 || iCode < 0) {
    throw new Error(`Unexpected CSV header: ${header.join(" | ")}`);
  }
  const out: SubRow[] = [];
  for (let r = 1; r < rows.length; r++) {
    const line = rows[r]!;
    const stateName = (line[iState] ?? "").trim();
    const districtName = (line[iDist] ?? "").trim();
    const subName = (line[iSub] ?? "").trim();
    const subCode = (line[iCode] ?? "").trim();
    if (!stateName || !districtName || !subName || !subCode) continue;
    out.push({ stateName, districtName, subName, subCode });
  }
  return out;
}

async function upsertMandal(data: {
  externalCode: string;
  name: string;
  parentId: string;
}): Promise<string> {
  if (DRY) return `dry-${data.externalCode}`;
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    INSERT INTO "Location" (id, name, level, "externalCode", "parentId", "createdAt")
    VALUES (
      md5(random()::text || clock_timestamp()::text),
      ${data.name},
      'MANDAL'::"LocationLevel",
      ${data.externalCode},
      ${data.parentId},
      NOW()
    )
    ON CONFLICT ("externalCode") DO UPDATE SET
      name = EXCLUDED.name,
      level = EXCLUDED.level,
      "parentId" = EXCLUDED."parentId"
    RETURNING id
  `;
  return rows[0]!.id;
}

function titleCaseName(raw: string) {
  return raw
    .toLowerCase()
    .split(/\s+/)
    .map((w) => (w.length <= 2 && /^(i|ii|iii)$/i.test(w) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(" ")
    .replace(/\bHq\b/g, "HQ");
}

function findDistrictId(
  stateName: string,
  districtName: string,
  byStateDist: Map<string, Map<string, string>>,
  allDistricts: { id: string; name: string; stateKey: string }[]
): string | null {
  const sk = normKey(stateName);
  const dk = normKey(districtName);
  const inState = byStateDist.get(sk);
  if (inState) {
    const exact = inState.get(dk);
    if (exact) return exact;
    for (const [k, id] of inState) {
      if (k.includes(dk) || dk.includes(k) || isNearPlaceName(k, dk)) return id;
    }
  }
  // Fallback: district name only (rare collisions across states).
  const hits = allDistricts.filter((d) => {
    const n = normKey(d.name);
    return n === dk || n.includes(dk) || dk.includes(n) || isNearPlaceName(n, dk);
  });
  if (hits.length === 1) return hits[0]!.id;
  const sameState = hits.filter((h) => h.stateKey === sk);
  if (sameState.length === 1) return sameState[0]!.id;
  return null;
}

async function main() {
  mkdirSync(CACHE, { recursive: true });
  console.log(DRY ? "DRY RUN" : "IMPORT", "mandals + locality reparent");

  const csvPath = join(CACHE, "lgd-3-subdistrict.csv");
  await download(SUBDISTRICT_URL, csvPath);
  const subs = loadSubdistricts(csvPath);
  console.log("subdistrict rows", subs.length);

  const districts = await prisma.location.findMany({
    where: { level: "DISTRICT" },
    select: { id: true, name: true, parentId: true, parent: { select: { name: true } } },
  });
  const allDistricts = districts.map((d) => ({
    id: d.id,
    name: d.name,
    stateKey: normKey(d.parent?.name ?? ""),
  }));
  const byStateDist = new Map<string, Map<string, string>>();
  for (const d of allDistricts) {
    if (!byStateDist.has(d.stateKey)) byStateDist.set(d.stateKey, new Map());
    byStateDist.get(d.stateKey)!.set(normKey(d.name), d.id);
  }
  console.log("districts in db", districts.length);

  let created = 0;
  let matched = 0;
  let unmatched = 0;
  const mandalsByDistrict = new Map<string, { id: string; name: string; key: string }[]>();
  const unmatchedSamples: string[] = [];

  for (const s of subs) {
    const districtId = findDistrictId(s.stateName, s.districtName, byStateDist, allDistricts);
    if (!districtId) {
      unmatched++;
      if (unmatchedSamples.length < 12) unmatchedSamples.push(`${s.stateName} / ${s.districtName} / ${s.subName}`);
      continue;
    }
    matched++;
    const name = titleCaseName(s.subName);
    const externalCode = code("in", "mandal", "lgd", s.subCode);
    const id = await upsertMandal({ externalCode, name, parentId: districtId });
    const list = mandalsByDistrict.get(districtId) ?? [];
    list.push({ id, name, key: normKey(name) });
    mandalsByDistrict.set(districtId, list);
    created++;
    if (created % 1000 === 0) console.log("mandals upserted…", created);
  }
  console.log({ mandalsUpserted: created, csvMatchedDistrict: matched, csvUnmatchedDistrict: unmatched });
  if (unmatchedSamples.length) console.log("unmatched samples", unmatchedSamples);

  // Every district gets a "{District} area" fallback mandal for towns that don't match LGD names.
  let fallbacks = 0;
  for (const d of districts) {
    const list = mandalsByDistrict.get(d.id) ?? [];
    const fallbackKey = normKey(`${d.name} area`);
    const hasFallback = list.some((m) => m.key === fallbackKey);
    if (!hasFallback) {
      const id = await ensureFallbackMandal(prisma, d.id, d.name, DRY);
      list.push({ id, name: `${d.name} area`, key: fallbackKey });
      fallbacks++;
    }
    mandalsByDistrict.set(d.id, list);
  }
  console.log("fallback mandals ensured", fallbacks);

  if (SKIP_REPARENT) {
    console.log("skip reparent");
    return;
  }

  // GeoNames/PIN park localities under "{District} area" first. Reparent onto named LGD
  // mandals by: (1) name, (2) shared PIN with a HQ/matched locality, (3) nearest mandal HQ.
  // Never leave LOCALITY rows under STATE/DISTRICT/null after this pass.
  function haversineKm(aLat: number, aLng: number, bLat: number, bLng: number) {
    const R = 6371;
    const toRad = (d: number) => (d * Math.PI) / 180;
    const dLat = toRad(bLat - aLat);
    const dLng = toRad(bLng - aLng);
    const s =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
  }

  function matchMandalByName(real: { id: string; name: string; key: string }[], townName: string) {
    const tk = normKey(townName);
    for (const m of real) {
      if (m.key === tk || isNearPlaceName(m.key, tk)) return m;
    }
    for (const m of real) {
      if (m.key.length >= 4 && (tk.includes(m.key) || m.key.includes(tk) || tk.startsWith(m.key) || m.key.startsWith(tk))) {
        return m;
      }
    }
    return null;
  }

  const towns = await prisma.location.findMany({
    where: {
      level: "LOCALITY",
      OR: [
        { parent: { level: "DISTRICT" } },
        { parent: { level: "STATE" } },
        { parentId: null },
        { parent: { level: "MANDAL", name: { endsWith: " area", mode: "insensitive" } } },
      ],
    },
    select: {
      id: true,
      name: true,
      parentId: true,
      postalCode: true,
      lat: true,
      lng: true,
      parent: { select: { id: true, level: true, parentId: true, name: true } },
    },
  });
  console.log("localities needing reparent", towns.length);

  // Seed mandal HQ coords from towns already under named mandals + name-matched candidates.
  const mandalHq = new Map<string, { lat: number; lng: number }>();
  const seeded = await prisma.location.findMany({
    where: {
      level: "LOCALITY",
      lat: { not: null },
      lng: { not: null },
      parent: { level: "MANDAL", NOT: { name: { endsWith: " area", mode: "insensitive" } } },
    },
    select: { parentId: true, lat: true, lng: true },
  });
  for (const s of seeded) {
    if (!s.parentId || s.lat == null || s.lng == null) continue;
    if (!mandalHq.has(s.parentId)) mandalHq.set(s.parentId, { lat: s.lat, lng: s.lng });
  }

  function resolveDistrictId(t: {
    parent: { id: string; level: string; parentId: string | null; name: string } | null;
    lat: number | null;
    lng: number | null;
  }): string | null {
    if (!t.parent) return null;
    if (t.parent.level === "DISTRICT") return t.parent.id;
    if (t.parent.level === "MANDAL") return t.parent.parentId;
    if (t.parent.level === "STATE") {
      const stateId = t.parent.id;
      const dists = districts.filter((d) => d.parentId === stateId);
      if (dists.length === 1) return dists[0]!.id;
      if (t.lat != null && t.lng != null && dists.length) {
        let bestId: string | null = null;
        let bestKm = Infinity;
        for (const d of dists) {
          const list = mandalsByDistrict.get(d.id) ?? [];
          for (const m of list) {
            const hq = mandalHq.get(m.id);
            if (!hq) continue;
            const km = haversineKm(t.lat, t.lng, hq.lat, hq.lng);
            if (km < bestKm) {
              bestKm = km;
              bestId = d.id;
            }
          }
        }
        if (bestId) return bestId;
      }
      return dists[0]?.id ?? null;
    }
    return null;
  }

  let named = 0;
  let byPin = 0;
  let byNear = 0;
  let toFallback = 0;
  let skipped = 0;
  const choice = new Map<string, string>(); // townId → mandalId
  const pinAnchor = new Map<string, string>(); // `${districtId}:${pin}` → mandalId

  // Pass 1: name match (+ record PIN anchors and HQ coords)
  for (const t of towns) {
    const districtId = resolveDistrictId(t);
    if (!districtId) {
      skipped++;
      continue;
    }

    const mandals = mandalsByDistrict.get(districtId);
    if (!mandals?.length) {
      skipped++;
      continue;
    }
    const real = mandals.filter((m) => !m.name.toLowerCase().endsWith(" area"));
    const best = matchMandalByName(real, t.name);
    if (best) {
      choice.set(t.id, best.id);
      named++;
      if (t.postalCode && /^\d{6}$/.test(t.postalCode)) {
        pinAnchor.set(`${districtId}:${t.postalCode}`, best.id);
      }
      if (t.lat != null && t.lng != null && !mandalHq.has(best.id)) {
        mandalHq.set(best.id, { lat: t.lat, lng: t.lng });
      }
    }
  }

  // Pass 2: same PIN as a name-matched HQ → same mandal (village BOs under that SO)
  for (const t of towns) {
    if (choice.has(t.id)) continue;
    if (!t.postalCode || !/^\d{6}$/.test(t.postalCode)) continue;
    const districtId = resolveDistrictId(t);
    if (!districtId) continue;
    const anchor = pinAnchor.get(`${districtId}:${t.postalCode}`);
    if (!anchor) continue;
    choice.set(t.id, anchor);
    byPin++;
  }

  // Pass 3: nearest named mandal HQ within 35km (same district)
  const MAX_KM = 35;
  for (const t of towns) {
    if (choice.has(t.id)) continue;
    if (t.lat == null || t.lng == null) continue;
    const districtId = resolveDistrictId(t);
    if (!districtId) continue;
    const mandals = mandalsByDistrict.get(districtId) ?? [];
    const real = mandals.filter((m) => !m.name.toLowerCase().endsWith(" area"));
    let bestId: string | null = null;
    let bestKm = Infinity;
    for (const m of real) {
      const hq = mandalHq.get(m.id);
      if (!hq) continue;
      const km = haversineKm(t.lat, t.lng, hq.lat, hq.lng);
      if (km < bestKm) {
        bestKm = km;
        bestId = m.id;
      }
    }
    if (bestId && bestKm <= MAX_KM) {
      choice.set(t.id, bestId);
      byNear++;
    }
  }

  // Pass 4: leftover → district fallback mandal
  const updates: { id: string; parentId: string }[] = [];
  for (const t of towns) {
    const districtId = resolveDistrictId(t);
    if (!districtId) continue;
    const mandals = mandalsByDistrict.get(districtId);
    if (!mandals?.length) continue;
    const fallback = mandals.find((m) => m.name.toLowerCase().endsWith(" area")) ?? mandals[mandals.length - 1]!;
    const nextParent = choice.get(t.id) ?? fallback.id;
    if (!choice.has(t.id)) toFallback++;
    if (t.parentId === nextParent) continue;
    updates.push({ id: t.id, parentId: nextParent });
  }

  console.log({
    matchedByName: named,
    matchedByPin: byPin,
    matchedByNear: byNear,
    assignedFallback: toFallback,
    skipped,
    updates: updates.length,
  });

  if (!DRY && updates.length) {
    const BATCH = 400;
    for (let i = 0; i < updates.length; i += BATCH) {
      const chunk = updates.slice(i, i + BATCH);
      // VALUES list via unnest
      const ids = chunk.map((c) => c.id);
      const parents = chunk.map((c) => c.parentId);
      await prisma.$executeRaw`
        UPDATE "Location" AS l
        SET "parentId" = data.parent_id
        FROM (
          SELECT UNNEST(${ids}::text[]) AS id, UNNEST(${parents}::text[]) AS parent_id
        ) AS data
        WHERE l.id = data.id
      `;
      if ((i / BATCH) % 20 === 0) console.log("reparented…", Math.min(i + BATCH, updates.length));
    }
  }

  // Towns already under a MANDAL are fine. Report final shape.
  const by = await prisma.location.groupBy({ by: ["level"], _count: true });
  console.log("byLevel", by);
  const townsUnderDistrict = await prisma.location.count({
    where: { level: "LOCALITY", parent: { level: "DISTRICT" } },
  });
  const townsUnderMandal = await prisma.location.count({
    where: { level: "LOCALITY", parent: { level: "MANDAL" } },
  });
  console.log({
    localitiesUnderDistrict: townsUnderDistrict,
    localitiesUnderMandal: townsUnderMandal,
    STATUS: townsUnderDistrict === 0 ? "HIERARCHY_OK" : "LOCALITIES_STILL_UNDER_DISTRICT",
  });

  writeFileSync(
    join(CACHE, "mandal-import-summary.json"),
    JSON.stringify(
      {
        at: new Date().toISOString(),
        mandalsUpserted: created,
        unmatchedDistrictRows: unmatched,
        matchedByName: named,
        matchedByPin: byPin,
        matchedByNear: byNear,
        assignedFallback: toFallback,
        townsUnderDistrict,
        townsUnderMandal,
      },
      null,
      2
    )
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
