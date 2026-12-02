/**
 * Import India Post PIN localities.
 * English / Latin names only. Idempotent via externalCode.
 *
 * Hierarchy: LOCALITY under MANDAL (district fallback mandal), PINCODE under LOCALITY.
 * PINCODE is search/GPS only — never a news place.
 *
 *   npx tsx scripts/import-india-pincodes.ts
 *   npx tsx scripts/import-india-pincodes.ts --dry-run
 *   npx tsx scripts/import-india-pincodes.ts --cleanup-names
 */
import { createWriteStream, existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import { dirname, join } from "path";
import { pipeline } from "stream/promises";
import { Readable } from "stream";
import { PrismaClient } from "@prisma/client";
import { isNearPlaceName, normalizePlaceKey } from "../src/lib/locations";
import { ensureFallbackMandal } from "./_place-hierarchy";

const prisma = new PrismaClient();
const ROOT = join(__dirname, "..");
const CACHE = join(ROOT, "data", "cache");
const DRY = process.argv.includes("--dry-run");
const CLEANUP = process.argv.includes("--cleanup-names");

/** Public mirror of All India PIN directory (CSV). */
const PIN_URL =
  "https://raw.githubusercontent.com/dropdevrahul/pincodes-india/main/pincode.csv";

function slug(s: string) {
  return s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** Keep Latin letters/digits/spaces/punctuation; empty if no Latin letter. */
function englishName(raw: string): string | null {
  const n = raw
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!/[A-Za-z]/.test(n)) return null;
  return n;
}

function normKey(s: string) {
  return s
    .toLowerCase()
    .replace(/\b(district|dist\.?)\b/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

async function download(url: string, dest: string) {
  mkdirSync(dirname(dest), { recursive: true });
  if (existsSync(dest) && (await import("fs")).statSync(dest).size > 1000) {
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

function parseCsv(text: string): Record<string, string>[] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return [];
  const headers = lines[0].split(",").map((h) => h.trim().replace(/^"|"$/g, ""));
  const rows: Record<string, string>[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols: string[] = [];
    let cur = "";
    let q = false;
    for (const ch of lines[i]) {
      if (ch === '"') {
        q = !q;
        continue;
      }
      if (ch === "," && !q) {
        cols.push(cur.trim());
        cur = "";
        continue;
      }
      cur += ch;
    }
    cols.push(cur.trim());
    const row: Record<string, string> = {};
    headers.forEach((h, idx) => {
      row[h] = (cols[idx] ?? "").replace(/^"|"$/g, "");
    });
    rows.push(row);
  }
  return rows;
}

function pick(row: Record<string, string>, keys: string[]) {
  for (const k of keys) {
    const found = Object.keys(row).find((h) => h.toLowerCase() === k.toLowerCase());
    if (found && row[found]) return row[found];
  }
  return "";
}

async function cleanupNonLatinNames() {
  console.log("cleanup: English-only Location.name …");
  const rows = await prisma.$queryRaw<{ id: string; name: string }[]>`
    SELECT id, name FROM "Location"
    WHERE name ~ '[^[:ascii:]]'
  `;
  let fixed = 0;
  for (const r of rows) {
    const en = englishName(r.name);
    if (!en || en === r.name) continue;
    if (!DRY) {
      await prisma.location.update({ where: { id: r.id }, data: { name: en } });
    }
    fixed++;
  }
  console.log(`cleanup updated ${fixed} / ${rows.length}`);
}

async function main() {
  if (CLEANUP) {
    await cleanupNonLatinNames();
    if (!process.argv.includes("--import")) {
      await prisma.$disconnect();
      return;
    }
  }

  const path = join(CACHE, "pincode.csv");
  try {
    await download(PIN_URL, path);
  } catch (e) {
    console.warn("PIN download failed:", (e as Error).message);
    console.warn("Place a CSV at", path, "and re-run.");
    await prisma.$disconnect();
    process.exit(1);
  }

  const text = readFileSync(path, "utf8");
  const rawRows = parseCsv(text);
  console.log("parsed pin rows", rawRows.length);

  const districts = await prisma.location.findMany({
    where: { level: "DISTRICT" },
    select: { id: true, name: true, parentId: true },
  });
  const byDistrict = new Map<string, { id: string; name: string; parentId: string | null }>();
  for (const d of districts) {
    byDistrict.set(normKey(d.name), { id: d.id, name: d.name, parentId: d.parentId });
  }

  const states = await prisma.location.findMany({
    where: { level: "STATE" },
    select: { id: true, name: true },
  });
  const byState = new Map(states.map((s) => [normKey(s.name), s.id]));

  // Prefer named LGD mandals when the office name matches; else "{District} area".
  const mandalsByDistrict = new Map<string, { id: string; name: string; key: string; fallback: boolean }[]>();
  const allMandals = await prisma.location.findMany({
    where: { level: "MANDAL" },
    select: { id: true, name: true, parentId: true },
  });
  for (const m of allMandals) {
    if (!m.parentId) continue;
    const list = mandalsByDistrict.get(m.parentId) ?? [];
    list.push({
      id: m.id,
      name: m.name,
      key: normalizePlaceKey(m.name) || normKey(m.name),
      fallback: m.name.toLowerCase().endsWith(" area"),
    });
    mandalsByDistrict.set(m.parentId, list);
  }

  const fallbackByDistrict = new Map<string, string>();
  async function mandalForOffice(districtId: string, districtName: string, officeName: string) {
    const list = mandalsByDistrict.get(districtId) ?? [];
    const tk = normalizePlaceKey(officeName) || normKey(officeName);
    const real = list.filter((m) => !m.fallback);
    for (const m of real) {
      if (m.key === tk || isNearPlaceName(m.key, tk)) return m.id;
    }
    for (const m of real) {
      if (m.key.length >= 4 && (tk.includes(m.key) || m.key.includes(tk) || tk.startsWith(m.key) || m.key.startsWith(tk))) {
        return m.id;
      }
    }
    let fallbackId = list.find((m) => m.fallback)?.id ?? fallbackByDistrict.get(districtId);
    if (!fallbackId) {
      fallbackId = await ensureFallbackMandal(prisma, districtId, districtName, DRY);
      fallbackByDistrict.set(districtId, fallbackId);
      const flist = mandalsByDistrict.get(districtId) ?? [];
      flist.push({
        id: fallbackId,
        name: `${districtName} area`,
        key: normalizePlaceKey(`${districtName} area`) || normKey(`${districtName} area`),
        fallback: true,
      });
      mandalsByDistrict.set(districtId, flist);
    }
    return fallbackId;
  }

  let ok = 0;
  let skip = 0;
  const batch: {
    name: string;
    postalCode: string;
    externalCode: string;
    mandalId: string;
    townCode: string;
    lat: number | null;
    lng: number | null;
    districtId: string;
  }[] = [];

  for (const row of rawRows) {
    const pin = pick(row, ["pincode", "Pincode", "PinCode", "PINCODE"]).replace(/\D/g, "");
    if (!/^\d{6}$/.test(pin)) {
      skip++;
      continue;
    }
    const office = englishName(pick(row, ["officename", "Office Name", "officeName", "OfficeName", "officename "]));
    const district = englishName(pick(row, ["district", "District", "Districtname", "districtname"]));
    const state = englishName(pick(row, ["statename", "State", "statename ", "StateName"]));
    if (!office) {
      skip++;
      continue;
    }
    let districtRow = district ? byDistrict.get(normKey(district)) : undefined;
    // State-only match is too coarse for a mandal — skip rather than hang town under state.
    if (!districtRow) {
      skip++;
      continue;
    }
    void state;
    const cleanName = office.replace(/\s+B\.?O\.?$/i, "").replace(/\s+S\.?O\.?$/i, "").trim() || office;
    const mandalId = await mandalForOffice(districtRow.id, districtRow.name, cleanName);
    const latRaw = pick(row, ["latitude", "Latitude", "lat"]);
    const lngRaw = pick(row, ["longitude", "Longitude", "long", "lng"]);
    const lat = latRaw ? Number(latRaw) : NaN;
    const lng = lngRaw ? Number(lngRaw) : NaN;
    batch.push({
      name: cleanName,
      postalCode: pin,
      externalCode: `in:pin:${pin}:${slug(office)}`,
      mandalId,
      townCode: `in:pin-town:${mandalId}:${slug(cleanName)}`,
      lat: Number.isFinite(lat) ? lat : null,
      lng: Number.isFinite(lng) ? lng : null,
      districtId: districtRow.id,
    });
  }

  // If any office under a PIN matched a named mandal, put every office with that PIN there.
  const fallbackIds = new Set<string>();
  for (const list of mandalsByDistrict.values()) {
    for (const m of list) if (m.fallback) fallbackIds.add(m.id);
  }
  const pinMandal = new Map<string, string>();
  for (const row of batch) {
    if (!fallbackIds.has(row.mandalId)) pinMandal.set(`${row.districtId}:${row.postalCode}`, row.mandalId);
  }
  let pinPropagated = 0;
  for (const row of batch) {
    const shared = pinMandal.get(`${row.districtId}:${row.postalCode}`);
    if (shared && row.mandalId !== shared) {
      row.mandalId = shared;
      row.townCode = `in:pin-town:${shared}:${slug(row.name)}`;
      pinPropagated++;
    }
  }
  console.log(`pin→mandal propagated offices=${pinPropagated}`);

  console.log(`ready to upsert ${batch.length} PIN offices (skipped ${skip}) dry=${DRY}`);
  if (DRY) {
    writeFileSync(join(CACHE, "pin-sample.json"), JSON.stringify(batch.slice(0, 20), null, 2));
    await prisma.$disconnect();
    return;
  }

  // Dedupe towns by mandal + office slug so search can match villages GeoNames misses.
  const townByKey = new Map<
    string,
    { name: string; postalCode: string; parentId: string; lat: number | null; lng: number | null; externalCode: string }
  >();
  for (const row of batch) {
    const prev = townByKey.get(row.townCode);
    if (!prev) {
      townByKey.set(row.townCode, {
        name: row.name,
        postalCode: row.postalCode,
        parentId: row.mandalId,
        lat: row.lat,
        lng: row.lng,
        externalCode: row.townCode,
      });
    } else if ((!prev.lat || !prev.lng) && row.lat && row.lng) {
      prev.lat = row.lat;
      prev.lng = row.lng;
      prev.postalCode = row.postalCode;
    }
  }

  const towns = [...townByKey.values()];
  console.log(`upserting ${towns.length} LOCALITY rows from PIN offices (under mandals)…`);
  let townOk = 0;
  for (let i = 0; i < towns.length; i += 200) {
    const slice = towns.slice(i, i + 200);
    for (const row of slice) {
      await prisma.$executeRaw`
        INSERT INTO "Location" (id, name, level, lat, lng, "postalCode", "externalCode", "parentId", "createdAt")
        VALUES (
          gen_random_uuid()::text,
          ${row.name},
          'LOCALITY'::"LocationLevel",
          ${row.lat},
          ${row.lng},
          ${row.postalCode},
          ${row.externalCode},
          ${row.parentId},
          NOW()
        )
        ON CONFLICT ("externalCode") DO UPDATE SET
          name = EXCLUDED.name,
          "postalCode" = COALESCE(EXCLUDED."postalCode", "Location"."postalCode"),
          "parentId" = EXCLUDED."parentId",
          lat = COALESCE(EXCLUDED.lat, "Location".lat),
          lng = COALESCE(EXCLUDED.lng, "Location".lng)
      `;
      townOk++;
    }
    if (i % 2000 === 0) console.log(`… towns ${townOk}/${towns.length}`);
  }
  console.log(`towns upserted ${townOk}`);

  const townIdByCode = new Map<string, string>();
  for (let i = 0; i < towns.length; i += 500) {
    const codes = towns.slice(i, i + 500).map((t) => t.externalCode);
    const rows = await prisma.location.findMany({
      where: { externalCode: { in: codes } },
      select: { id: true, externalCode: true },
    });
    for (const r of rows) if (r.externalCode) townIdByCode.set(r.externalCode, r.id);
  }

  console.log(`upserting ${batch.length} PINCODE rows (under towns)…`);
  const chunk = 200;
  for (let i = 0; i < batch.length; i += chunk) {
    const slice = batch.slice(i, i + chunk);
    for (const row of slice) {
      const townId = townIdByCode.get(row.townCode) ?? row.mandalId;
      await prisma.$executeRaw`
        INSERT INTO "Location" (id, name, level, lat, lng, "postalCode", "externalCode", "parentId", "createdAt")
        VALUES (
          gen_random_uuid()::text,
          ${row.name},
          'PINCODE'::"LocationLevel",
          ${row.lat},
          ${row.lng},
          ${row.postalCode},
          ${row.externalCode},
          ${townId},
          NOW()
        )
        ON CONFLICT ("externalCode") DO UPDATE SET
          name = EXCLUDED.name,
          "postalCode" = EXCLUDED."postalCode",
          "parentId" = EXCLUDED."parentId",
          lat = COALESCE(EXCLUDED.lat, "Location".lat),
          lng = COALESCE(EXCLUDED.lng, "Location".lng)
      `;
      ok++;
    }
    if (i % 2000 === 0) console.log(`… pins ${ok}/${batch.length}`);
  }

  await prisma.$executeRaw`CREATE INDEX IF NOT EXISTS location_postal_code_idx ON "Location" ("postalCode")`;

  const pinTotal = Number(
    (await prisma.$queryRaw<{ c: bigint }[]>`SELECT COUNT(*)::bigint AS c FROM "Location" WHERE level = 'PINCODE'`)[0].c
  );
  const townTotal = Number(
    (await prisma.$queryRaw<{ c: bigint }[]>`SELECT COUNT(*)::bigint AS c FROM "Location" WHERE level = 'LOCALITY'`)[0].c
  );
  console.log("done. PINCODE count =", pinTotal, "LOCALITY count =", townTotal, "pin upserts≈", ok, "locality upserts≈", townOk);
  await prisma.$disconnect();
}

main().catch(async (e) => {
  console.error(e);
  await prisma.$disconnect();
  process.exit(1);
});
