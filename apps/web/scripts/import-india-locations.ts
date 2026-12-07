/**
 * Batched India location import — run on the VPS / locally, not via HTTP.
 *
 * Sources (cached under data/cache/):
 *  1. States + districts — sab99r/Indian-States-And-Districts (official-style names)
 *  2. Cities with lat/lng — GeoNames IN dump (populated places)
 *
 * Usage:
 *   npx tsx scripts/import-india-locations.ts
 *   npx tsx scripts/import-india-locations.ts --admin-only
 *   npx tsx scripts/import-india-locations.ts --dry-run
 */
import { createWriteStream, existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import { dirname, join } from "path";
import { pipeline } from "stream/promises";
import { Readable } from "stream";
import { execSync } from "child_process";
import { PrismaClient } from "@prisma/client";
import { ensureFallbackMandal } from "./_place-hierarchy";

const prisma = new PrismaClient();
const ROOT = join(__dirname, "..");
const CACHE = join(ROOT, "data", "cache");
const DRY = process.argv.includes("--dry-run");
const ADMIN_ONLY = process.argv.includes("--admin-only");

const STATES_URL =
  "https://raw.githubusercontent.com/sab99r/Indian-States-And-Districts/master/states-and-districts.json";
const GEONAMES_IN_URL = "https://download.geonames.org/export/dump/IN.zip";

type StateRow = { state: string; districts: string[] };
type GeoCity = { name: string; lat: number; lng: number; admin1: string; admin2: string };

function code(...parts: string[]) {
  return parts
    .map((p) =>
      p
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
    )
    .filter(Boolean)
    .join(":");
}

function norm(s: string) {
  return s
    .toLowerCase()
    .replace(/\b(district|dist\.?)\b/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

async function download(url: string, dest: string) {
  mkdirSync(dirname(dest), { recursive: true });
  if (existsSync(dest) && (await import("fs")).statSync(dest).size > 100) {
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

async function ensureStatesDistricts(): Promise<StateRow[]> {
  const path = join(CACHE, "states-and-districts.json");
  await download(STATES_URL, path);
  const raw = JSON.parse(readFileSync(path, "utf8")) as { states: StateRow[] };
  return raw.states;
}

const ADMIN1: Record<string, string> = {
  "01": "Andaman and Nicobar Islands",
  "02": "Andhra Pradesh",
  "03": "Arunachal Pradesh",
  "04": "Assam",
  "05": "Bihar",
  "06": "Chandigarh",
  "07": "Chhattisgarh",
  "08": "Dadra and Nagar Haveli and Daman and Diu",
  "09": "Delhi",
  "10": "Goa",
  "11": "Gujarat",
  "12": "Haryana",
  "13": "Himachal Pradesh",
  "14": "Jammu and Kashmir",
  "15": "Jharkhand",
  "16": "Karnataka",
  "17": "Kerala",
  "18": "Ladakh",
  "19": "Lakshadweep",
  "20": "Madhya Pradesh",
  "21": "Maharashtra",
  "22": "Manipur",
  "23": "Meghalaya",
  "24": "Mizoram",
  "25": "Nagaland",
  "26": "Odisha",
  "27": "Puducherry",
  "28": "Punjab",
  "29": "Rajasthan",
  "30": "Sikkim",
  "31": "Tamil Nadu",
  "32": "Telangana",
  "33": "Tripura",
  "34": "Uttar Pradesh",
  "35": "Uttarakhand",
  "36": "West Bengal",
  AN: "Andaman and Nicobar Islands",
  AP: "Andhra Pradesh",
  AR: "Arunachal Pradesh",
  AS: "Assam",
  BR: "Bihar",
  CH: "Chandigarh",
  CT: "Chhattisgarh",
  DH: "Dadra and Nagar Haveli and Daman and Diu",
  DL: "Delhi",
  GA: "Goa",
  GJ: "Gujarat",
  HR: "Haryana",
  HP: "Himachal Pradesh",
  JK: "Jammu and Kashmir",
  JH: "Jharkhand",
  KA: "Karnataka",
  KL: "Kerala",
  LA: "Ladakh",
  LD: "Lakshadweep",
  MP: "Madhya Pradesh",
  MH: "Maharashtra",
  MN: "Manipur",
  ML: "Meghalaya",
  MZ: "Mizoram",
  NL: "Nagaland",
  OR: "Odisha",
  PY: "Puducherry",
  PB: "Punjab",
  RJ: "Rajasthan",
  SK: "Sikkim",
  TN: "Tamil Nadu",
  TG: "Telangana",
  TR: "Tripura",
  UP: "Uttar Pradesh",
  UT: "Uttarakhand",
  WB: "West Bengal",
};

async function ensureGeoCities(): Promise<GeoCity[]> {
  const zipPath = join(CACHE, "IN.zip");
  const jsonPath = join(CACHE, "geonames-in-cities.json");
  if (existsSync(jsonPath)) {
    console.log("cache hit", jsonPath);
    return JSON.parse(readFileSync(jsonPath, "utf8")) as GeoCity[];
  }
  await download(GEONAMES_IN_URL, zipPath);
  const txtPath = join(CACHE, "IN.txt");
  if (!existsSync(txtPath)) {
    if (process.platform === "win32") {
      execSync(`powershell -NoProfile -Command "Expand-Archive -Force '${zipPath}' '${CACHE}'"`, {
        stdio: "inherit",
      });
    } else {
      execSync(`unzip -o "${zipPath}" -d "${CACHE}"`, { stdio: "inherit" });
    }
  }
  if (!existsSync(txtPath)) throw new Error(`Missing ${txtPath}`);

  const lines = readFileSync(txtPath, "utf8").split(/\r?\n/);
  const out: GeoCity[] = [];
  for (const line of lines) {
    if (!line) continue;
    const c = line.split("\t");
    if (c[6] !== "P") continue;
    if (!["PPL", "PPLA", "PPLA2", "PPLA3", "PPLA4", "PPLC", "PPLX"].includes(c[7])) continue;
    const lat = Number(c[4]);
    const lng = Number(c[5]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    out.push({ name: c[1], lat, lng, admin1: c[10] || "", admin2: c[11] || "" });
  }
  writeFileSync(jsonPath, JSON.stringify(out));
  console.log(`parsed ${out.length} GeoNames populated places`);
  return out;
}

/** Raw upsert so we don't depend on a freshly generated Prisma client mid-dev. */
async function upsertLocation(data: {
  externalCode: string;
  name: string;
  level: "STATE" | "DISTRICT" | "MANDAL" | "LOCALITY";
  parentId: string | null;
  lat?: number | null;
  lng?: number | null;
}): Promise<string> {
  if (DRY) return `dry-${data.externalCode}`;
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    INSERT INTO "Location" (id, name, level, lat, lng, "externalCode", "parentId", "createdAt")
    VALUES (
      md5(random()::text || clock_timestamp()::text),
      ${data.name},
      ${data.level}::"LocationLevel",
      ${data.lat ?? null},
      ${data.lng ?? null},
      ${data.externalCode},
      ${data.parentId},
      NOW()
    )
    ON CONFLICT ("externalCode") DO UPDATE SET
      name = EXCLUDED.name,
      level = EXCLUDED.level,
      "parentId" = EXCLUDED."parentId",
      lat = COALESCE(EXCLUDED.lat, "Location".lat),
      lng = COALESCE(EXCLUDED.lng, "Location".lng)
    RETURNING id
  `;
  return rows[0].id;
}

async function ensureTrigramIndexes() {
  if (DRY) return;
  try {
    await prisma.$executeRawUnsafe(`CREATE EXTENSION IF NOT EXISTS pg_trgm`);
    await prisma.$executeRawUnsafe(
      `CREATE INDEX IF NOT EXISTS location_name_trgm ON "Location" USING gin (name gin_trgm_ops)`
    );
    await prisma.$executeRawUnsafe(
      `CREATE INDEX IF NOT EXISTS location_namete_trgm ON "Location" USING gin ("nameTe" gin_trgm_ops)`
    );
    await prisma.$executeRawUnsafe(
      `CREATE INDEX IF NOT EXISTS location_namehi_trgm ON "Location" USING gin ("nameHi" gin_trgm_ops)`
    );
    console.log("pg_trgm indexes ready");
  } catch (e) {
    console.warn("pg_trgm skipped:", (e as Error).message);
  }
}

function resolveStateKey(
  admin1: string,
  stateId: Map<string, string>
): string | undefined {
  const mapped = ADMIN1[admin1];
  if (mapped && stateId.has(norm(mapped))) return norm(mapped);
  const n = norm(mapped || admin1);
  for (const k of stateId.keys()) {
    if (k === n || k.includes(n) || n.includes(k)) return k;
  }
  return undefined;
}

async function main() {
  mkdirSync(CACHE, { recursive: true });
  console.log(DRY ? "DRY RUN" : "IMPORT", ADMIN_ONLY ? "(admin only)" : "(admin + towns)");

  await ensureTrigramIndexes();

  const states = await ensureStatesDistricts();
  const stateId = new Map<string, string>();
  const districtId = new Map<string, string>();
  const districtsByState = new Map<string, { norm: string; id: string }[]>();

  let n = 0;
  for (const s of states) {
    const sk = norm(s.state);
    const rowId = await upsertLocation({
      externalCode: code("in", "state", s.state),
      name: s.state,
      level: "STATE",
      parentId: null,
    });
    stateId.set(sk, rowId);
    const dlist: { norm: string; id: string }[] = [];
    for (const d of s.districts) {
      const id = await upsertLocation({
        externalCode: code("in", "district", s.state, d),
        name: d,
        level: "DISTRICT",
        parentId: rowId,
      });
      districtId.set(`${sk}|${norm(d)}`, id);
      dlist.push({ norm: norm(d), id });
      n++;
    }
    districtsByState.set(sk, dlist);
    n++;
    if (n % 50 === 0) console.log("admin units…", n);
  }
  console.log(`states+districts done (${stateId.size} states)`);

  if (ADMIN_ONLY) {
    const total = Number((await prisma.$queryRaw<{ c: bigint }[]>`SELECT COUNT(*)::bigint AS c FROM "Location"`)[0].c);
    console.log("done (admin-only). Location count =", total);
    return;
  }

  let cities: GeoCity[] = [];
  try {
    cities = await ensureGeoCities();
  } catch (e) {
    console.warn("GeoNames unavailable:", (e as Error).message);
  }

  let townCount = 0;
  const districtCoords = new Map<string, { lat: number; lng: number; n: number }>();
  const districtNameById = new Map<string, string>();
  for (const [sk, list] of districtsByState) {
    void sk;
    for (const d of list) {
      // recover display name from state JSON via reverse lookup on upserts — use norm key as fallback
      if (!districtNameById.has(d.id)) districtNameById.set(d.id, d.norm);
    }
  }
  // Prefer real district names from DB when available
  const distRows = await prisma.location.findMany({
    where: { level: "DISTRICT", id: { in: [...new Set([...districtId.values()])] } },
    select: { id: true, name: true },
  });
  for (const d of distRows) districtNameById.set(d.id, d.name);

  const mandalByDistrict = new Map<string, string>();

  for (const city of cities) {
    const sk = resolveStateKey(city.admin1, stateId);
    if (!sk) continue;
    const districts = districtsByState.get(sk) ?? [];
    let parentDistrictId: string | null = null;
    const admin2 = norm(city.admin2 || "");
    if (admin2) {
      const hit = districts.find((d) => d.norm === admin2 || d.norm.includes(admin2) || admin2.includes(d.norm));
      if (hit) parentDistrictId = hit.id;
    }
    if (!parentDistrictId) parentDistrictId = districts[0]?.id ?? null;
    if (!parentDistrictId) continue;

    let mandalId = mandalByDistrict.get(parentDistrictId);
    if (!mandalId) {
      mandalId = await ensureFallbackMandal(
        prisma,
        parentDistrictId,
        districtNameById.get(parentDistrictId) ?? "District",
        DRY
      );
      mandalByDistrict.set(parentDistrictId, mandalId);
    }

    await upsertLocation({
      externalCode: code("in", "LOCALITY", sk, city.name, city.lat.toFixed(3), city.lng.toFixed(3)),
      name: city.name,
      level: "LOCALITY",
      parentId: mandalId,
      lat: city.lat,
      lng: city.lng,
    });
    townCount++;
    const agg = districtCoords.get(parentDistrictId) ?? { lat: 0, lng: 0, n: 0 };
    agg.lat += city.lat;
    agg.lng += city.lng;
    agg.n += 1;
    districtCoords.set(parentDistrictId, agg);
    if (townCount % 2000 === 0) console.log("towns…", townCount);
  }
  console.log(`towns upserted ${townCount} (under mandals)`);

  if (!DRY) {
    for (const [id, agg] of districtCoords) {
      if (agg.n < 1) continue;
      await prisma.$executeRaw`
        UPDATE "Location" SET lat = ${agg.lat / agg.n}, lng = ${agg.lng / agg.n}
        WHERE id = ${id} AND (lat IS NULL OR lng IS NULL)
      `;
    }
  }

  const total = Number((await prisma.$queryRaw<{ c: bigint }[]>`SELECT COUNT(*)::bigint AS c FROM "Location"`)[0].c);
  console.log("done. Location count =", total);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
