/**
 * Import LGD villages as LOCALITY (Town/Village) under the matching LGD MANDAL.
 *
 * Source: India Local Government Directory village dump
 *   https://github.com/planemad/india-local-government-directory
 *   administrative/4-village.csv.zip
 *
 * Usage:
 *   cd apps/web && npx tsx scripts/import-india-villages.ts
 *   npx tsx scripts/import-india-villages.ts --dry-run
 *   npx tsx scripts/import-india-villages.ts --limit=5000
 */
import { createWriteStream, existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import { dirname, join } from "path";
import { execSync } from "child_process";
import { pipeline } from "stream/promises";
import { Readable } from "stream";
import { PrismaClient } from "@prisma/client";
import { normalizePlaceKey } from "../src/lib/locations";
import { ensureFallbackMandal, placeCode } from "./_place-hierarchy";

const prisma = new PrismaClient();
const ROOT = join(__dirname, "..");
const CACHE = join(ROOT, "data", "cache");
const DRY = process.argv.includes("--dry-run");
const limitArg = process.argv.find((a) => a.startsWith("--limit="));
const LIMIT = limitArg ? Number(limitArg.split("=")[1]) : 0;

const VILLAGE_ZIP_URL =
  "https://raw.githubusercontent.com/planemad/india-local-government-directory/master/administrative/4-village.csv.zip";

type VillageRow = {
  stateName: string;
  districtName: string;
  subCode: string;
  villageCode: string;
  villageName: string;
};

function normKey(s: string) {
  return normalizePlaceKey(s) || s.toLowerCase().replace(/[^a-z0-9]+/g, "");
}

function titleCaseName(raw: string) {
  return raw
    .toLowerCase()
    .split(/\s+/)
    .map((w) => (w.length <= 2 && /^(i|ii|iii)$/i.test(w) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(" ")
    .replace(/\bHq\b/g, "HQ");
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

function ensureUnzippedCsv(zipPath: string, csvPath: string) {
  if (existsSync(csvPath) && readFileSync(csvPath).byteLength > 1000) {
    console.log("cache hit", csvPath);
    return;
  }
  console.log("unzip", zipPath);
  if (process.platform === "win32") {
    execSync(`powershell -NoProfile -Command "Expand-Archive -Force '${zipPath}' '${CACHE}'"`, {
      stdio: "inherit",
    });
  } else {
    execSync(`unzip -o "${zipPath}" -d "${CACHE}"`, { stdio: "inherit" });
  }
  if (!existsSync(csvPath)) {
    throw new Error(`Expected village CSV at ${csvPath} after unzip`);
  }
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

function loadVillages(path: string): VillageRow[] {
  const rows = parseCsv(readFileSync(path, "utf8"));
  if (rows.length < 2) throw new Error("empty village csv");
  const header = rows[0]!.map((h) => h.trim().toLowerCase());
  const iState = header.findIndex((h) => h.includes("state name"));
  const iDist = header.findIndex((h) => h.includes("district name"));
  const iSubCode = header.findIndex((h) => h.includes("subdistrict code") || h.includes("sub-district code"));
  const iVilCode = header.findIndex((h) => h.includes("village code"));
  const iVilName = header.findIndex(
    (h) => h.includes("village name") && (h.includes("engl") || h.includes("english"))
  );
  if (iState < 0 || iDist < 0 || iSubCode < 0 || iVilCode < 0 || iVilName < 0) {
    throw new Error(`Unexpected CSV header: ${header.join(" | ")}`);
  }
  const out: VillageRow[] = [];
  for (let r = 1; r < rows.length; r++) {
    const line = rows[r]!;
    const stateName = (line[iState] ?? "").trim();
    const districtName = (line[iDist] ?? "").trim();
    const subCode = (line[iSubCode] ?? "").trim();
    const villageCode = (line[iVilCode] ?? "").trim();
    const villageName = (line[iVilName] ?? "").trim();
    if (!stateName || !districtName || !subCode || !villageCode || !villageName) continue;
    out.push({ stateName, districtName, subCode, villageCode, villageName });
  }
  return out;
}

async function main() {
  mkdirSync(CACHE, { recursive: true });
  console.log(DRY ? "DRY RUN" : "IMPORT", "LGD villages → LOCALITY");

  const zipPath = join(CACHE, "lgd-4-village.csv.zip");
  const csvPath = join(CACHE, "4-village.csv");
  await download(VILLAGE_ZIP_URL, zipPath);
  ensureUnzippedCsv(zipPath, csvPath);

  let villages = loadVillages(csvPath);
  console.log("village rows", villages.length);
  if (LIMIT > 0) {
    villages = villages.slice(0, LIMIT);
    console.log("limited to", villages.length);
  }

  const mandals = await prisma.location.findMany({
    where: { level: "MANDAL", externalCode: { startsWith: "in:mandal:lgd:" } },
    select: { id: true, externalCode: true, parentId: true },
  });
  const mandalBySub = new Map<string, string>();
  for (const m of mandals) {
    if (!m.externalCode) continue;
    const sub = m.externalCode.replace(/^in:mandal:lgd:/, "");
    if (sub) mandalBySub.set(sub, m.id);
  }
  console.log("LGD mandals in db", mandalBySub.size);

  const districts = await prisma.location.findMany({
    where: { level: "DISTRICT" },
    select: { id: true, name: true, parent: { select: { name: true } } },
  });
  const districtByStateDist = new Map<string, string>();
  for (const d of districts) {
    const key = `${normKey(d.parent?.name ?? "")}:${normKey(d.name)}`;
    districtByStateDist.set(key, d.id);
  }

  const fallbackByDistrict = new Map<string, string>();
  async function fallbackMandal(districtId: string, districtName: string) {
    let id = fallbackByDistrict.get(districtId);
    if (id) return id;
    id = await ensureFallbackMandal(prisma, districtId, districtName, DRY);
    fallbackByDistrict.set(districtId, id);
    return id;
  }

  // Existing localities by mandal+name → reuse (dedupe GeoNames/PIN rows).
  const existing = await prisma.location.findMany({
    where: { level: "LOCALITY" },
    select: { id: true, name: true, parentId: true, externalCode: true },
  });
  const byMandalName = new Map<string, { id: string; externalCode: string | null }>();
  for (const e of existing) {
    if (!e.parentId) continue;
    byMandalName.set(`${e.parentId}:${normKey(e.name)}`, { id: e.id, externalCode: e.externalCode });
  }
  console.log("existing localities indexed", byMandalName.size);

  let matchedMandal = 0;
  let usedFallback = 0;
  let unmatched = 0;
  let upserted = 0;
  let reused = 0;
  let skippedDup = 0;
  const unmatchedSamples: string[] = [];
  const BATCH = 300;
  const pending: { externalCode: string; name: string; parentId: string }[] = [];

  async function flush() {
    if (!pending.length || DRY) {
      pending.length = 0;
      return;
    }
    for (const row of pending) {
      await prisma.$executeRaw`
        INSERT INTO "Location" (id, name, level, "externalCode", "parentId", "createdAt")
        VALUES (
          gen_random_uuid()::text,
          ${row.name},
          'LOCALITY'::"LocationLevel",
          ${row.externalCode},
          ${row.parentId},
          NOW()
        )
        ON CONFLICT ("externalCode") DO UPDATE SET
          name = EXCLUDED.name,
          level = EXCLUDED.level,
          "parentId" = EXCLUDED."parentId"
      `;
      upserted++;
    }
    pending.length = 0;
  }

  for (let i = 0; i < villages.length; i++) {
    const v = villages[i]!;
    const name = titleCaseName(v.villageName);
    const externalCode = placeCode("in", "lgd-village", v.villageCode);

    let parentId = mandalBySub.get(v.subCode) ?? null;
    if (parentId) {
      matchedMandal++;
    } else {
      const distId = districtByStateDist.get(`${normKey(v.stateName)}:${normKey(v.districtName)}`);
      if (!distId) {
        unmatched++;
        if (unmatchedSamples.length < 12) {
          unmatchedSamples.push(`${v.stateName} / ${v.districtName} / ${v.villageName} (sub ${v.subCode})`);
        }
        continue;
      }
      parentId = await fallbackMandal(distId, v.districtName);
      usedFallback++;
    }

    const nameKey = `${parentId}:${normKey(name)}`;
    const hit = byMandalName.get(nameKey);
    if (hit) {
      if (hit.externalCode === externalCode) {
        skippedDup++;
        continue;
      }
      // Adopt LGD code onto existing GeoNames/PIN locality (same mandal + name).
      if (!DRY) {
        if (hit.externalCode && hit.externalCode.startsWith("in:lgd-village:")) {
          skippedDup++;
          continue;
        }
        // Free the LGD code if another row already holds it, then stamp onto the name match.
        await prisma.$executeRaw`
          UPDATE "Location"
          SET "externalCode" = NULL
          WHERE "externalCode" = ${externalCode} AND id <> ${hit.id}
        `;
        await prisma.$executeRaw`
          UPDATE "Location"
          SET "externalCode" = ${externalCode}, "parentId" = ${parentId}, name = ${name}
          WHERE id = ${hit.id}
        `;
      }
      reused++;
      byMandalName.set(nameKey, { id: hit.id, externalCode });
      continue;
    }

    pending.push({ externalCode, name, parentId });
    byMandalName.set(nameKey, { id: `pending:${externalCode}`, externalCode });
    if (pending.length >= BATCH) {
      await flush();
      if (upserted % 5000 === 0) console.log("villages upserted…", upserted, "reused", reused);
    }
  }
  await flush();

  console.log({
    matchedMandal,
    usedFallback,
    unmatched,
    upserted,
    reused,
    skippedDup,
  });
  if (unmatchedSamples.length) console.log("unmatched samples", unmatchedSamples);

  if (!DRY) {
    const localityTotal = Number(
      (await prisma.$queryRaw<{ c: bigint }[]>`SELECT COUNT(*)::bigint AS c FROM "Location" WHERE level = 'LOCALITY'`)[0]
        ?.c ?? 0
    );
    const lgdLocality = Number(
      (
        await prisma.$queryRaw<{ c: bigint }[]>`
          SELECT COUNT(*)::bigint AS c FROM "Location"
          WHERE level = 'LOCALITY' AND "externalCode" LIKE 'in:lgd-village:%'
        `
      )[0]?.c ?? 0
    );
    console.log({ localityTotal, lgdVillageLocalities: lgdLocality });
    writeFileSync(
      join(CACHE, "village-import-summary.json"),
      JSON.stringify(
        {
          at: new Date().toISOString(),
          matchedMandal,
          usedFallback,
          unmatched,
          upserted,
          reused,
          skippedDup,
          localityTotal,
          lgdVillageLocalities: lgdLocality,
        },
        null,
        2
      )
    );
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
