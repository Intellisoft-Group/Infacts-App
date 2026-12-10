/**
 * Fast batched importer for India_places_with_coordinates.zip (LGD hierarchy + lat/lng + PIN).
 *
 * Usage:
 *   npm run db:import-lgd-zip -- --file "path/to/India_places_with_coordinates.zip" --fresh
 *
 * Options:
 *   --file <path>   Path to India_places_with_coordinates.zip (or extracted India_places_flat_lookup.csv)
 *   --fresh         Wipe all existing Location rows first (nulls FKs on stories/users/feeds; keeps stories)
 *   --no-pincodes   Skip PINCODE child rows
 */
import { createReadStream, existsSync, mkdtempSync, readFileSync, rmSync } from "fs";
import { tmpdir } from "os";
import { extname, join, resolve } from "path";
import { execFileSync } from "child_process";
import * as readline from "readline";
import { LocationLevel, PrismaClient } from "@prisma/client";

function loadEnvFile() {
  const path = resolve(process.cwd(), ".env");
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const i = t.indexOf("=");
    if (i < 1) continue;
    const key = t.slice(0, i).trim();
    let val = t.slice(i + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = val;
  }
}

loadEnvFile();

const prisma = new PrismaClient();
const BATCH_SIZE = 5000;

function argVal(flag: string): string | null {
  const idx = process.argv.indexOf(flag);
  if (idx >= 0 && idx + 1 < process.argv.length) return process.argv[idx + 1];
  return null;
}

function parseCsvLine(line: string): string[] {
  if (!line.includes('"')) return line.split(",");
  const out: string[] = [];
  let cur = "";
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQ && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQ = !inQ;
      }
    } else if (ch === "," && !inQ) {
      out.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

function parseCoord(s: string | undefined): number | null {
  if (!s) return null;
  const n = Number(s.trim());
  return Number.isFinite(n) ? n : null;
}

function extractZip(zipPath: string, destDir: string) {
  if (process.platform === "win32") {
    execFileSync(
      "powershell",
      [
        "-NoProfile",
        "-Command",
        `Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::ExtractToDirectory('${zipPath.replace(/'/g, "''")}', '${destDir.replace(/'/g, "''")}')`,
      ],
      { stdio: "inherit" },
    );
  } else {
    execFileSync("unzip", ["-oq", zipPath, "-d", destDir], { stdio: "inherit" });
  }
}

async function wipeAllPlaces() {
  console.log("[lgd-zip] --fresh: wiping existing Location rows...");
  const essDel = await prisma.localEssential.deleteMany({});
  console.log(`  deleted localEssentials=${essDel.count}`);
  await prisma.user.updateMany({ data: { locationId: null } });
  await prisma.story.updateMany({ data: { locationId: null } });
  await prisma.sourceFeed.updateMany({ data: { locationId: null } });
  await prisma.ingestItem.updateMany({ data: { locationId: null } });
  await prisma.task.updateMany({ data: { locationId: null } });
  await prisma.$executeRaw`UPDATE "Location" SET "parentId" = NULL`;
  const locDel = await prisma.location.deleteMany({});
  console.log(`  deleted locations=${locDel.count}`);
}

type NodeAccum = {
  name: string;
  parentCode?: string;
  latSum: number;
  lngSum: number;
  coordCount: number;
};

function addCoord(acc: NodeAccum, lat: number | null, lng: number | null) {
  if (lat !== null && lng !== null) {
    acc.latSum += lat;
    acc.lngSum += lng;
    acc.coordCount += 1;
  }
}

function avgCoord(acc: NodeAccum): { lat: number | null; lng: number | null } {
  if (acc.coordCount === 0) return { lat: null, lng: null };
  return {
    lat: Number((acc.latSum / acc.coordCount).toFixed(6)),
    lng: Number((acc.lngSum / acc.coordCount).toFixed(6)),
  };
}

async function main() {
  const fileArg = argVal("--file");
  if (!fileArg) {
    throw new Error('Missing --file <path-to-zip-or-csv>. Example: npm run db:import-lgd-zip -- --file "India_places_with_coordinates.zip" --fresh');
  }
  const inputPath = resolve(fileArg);
  if (!existsSync(inputPath)) {
    throw new Error(`File not found: ${inputPath}`);
  }
  const fresh = process.argv.includes("--fresh");
  const skipPincodes = process.argv.includes("--no-pincodes");

  let tmpDir: string | null = null;
  let flatCsvPath = inputPath;

  try {
    if (extname(inputPath).toLowerCase() === ".zip") {
      tmpDir = mkdtempSync(join(tmpdir(), "infacts-lgd-"));
      console.log(`[lgd-zip] Extracting ${inputPath} ...`);
      extractZip(inputPath, tmpDir);
      flatCsvPath = join(tmpDir, "India_places_flat_lookup.csv");
      if (!existsSync(flatCsvPath)) {
        throw new Error(`India_places_flat_lookup.csv not found inside ${inputPath}`);
      }
    }

    if (fresh) {
      await wipeAllPlaces();
    }

    // Pass 1: stream CSV to collect STATE, DISTRICT, MANDAL + averaged coordinates
    console.log("[lgd-zip] Pass 1: scanning states, districts, mandals...");
    const states = new Map<string, NodeAccum>();
    const districts = new Map<string, NodeAccum>();
    const mandals = new Map<string, NodeAccum>();

    let colIdx: Record<string, number> = {};
    let totalRows = 0;

    {
      const rl = readline.createInterface({
        input: createReadStream(flatCsvPath, { encoding: "utf8" }),
        crlfDelay: Infinity,
      });
      let first = true;
      for await (const line of rl) {
        if (!line) continue;
        const parts = parseCsvLine(line);
        if (first) {
          first = false;
          parts.forEach((h, i) => {
            colIdx[h.trim()] = i;
          });
          continue;
        }
        totalRows++;
        const state = parts[colIdx.state]?.trim();
        const district = parts[colIdx.district]?.trim();
        const mandal = parts[colIdx.mandal]?.trim();
        const stateCode = parts[colIdx.stateCode]?.trim() || state;
        const districtCode = parts[colIdx.districtCode]?.trim() || `${stateCode}:${district}`;
        const mandalCode = parts[colIdx.mandalCode]?.trim() || `${districtCode}:${mandal}`;
        const lat = parseCoord(parts[colIdx.lat]);
        const lng = parseCoord(parts[colIdx.lng]);

        if (state && stateCode) {
          let s = states.get(stateCode);
          if (!s) {
            s = { name: state, latSum: 0, lngSum: 0, coordCount: 0 };
            states.set(stateCode, s);
          }
          addCoord(s, lat, lng);
        }
        if (district && districtCode && stateCode) {
          let d = districts.get(districtCode);
          if (!d) {
            d = { name: district, parentCode: stateCode, latSum: 0, lngSum: 0, coordCount: 0 };
            districts.set(districtCode, d);
          }
          addCoord(d, lat, lng);
        }
        if (mandal && mandalCode && districtCode) {
          let m = mandals.get(mandalCode);
          if (!m) {
            m = { name: mandal, parentCode: districtCode, latSum: 0, lngSum: 0, coordCount: 0 };
            mandals.set(mandalCode, m);
          }
          addCoord(m, lat, lng);
        }
      }
    }

    console.log(
      `[lgd-zip] Scanned ${totalRows} rows → ${states.size} states, ${districts.size} districts, ${mandals.size} mandals`,
    );

    // Insert STATEs
    await prisma.location.createMany({
      data: [...states.entries()].map(([code, s]) => {
        const c = avgCoord(s);
        return {
          name: s.name,
          level: LocationLevel.STATE,
          externalCode: `in:lgd-state:${code}`,
          lat: c.lat,
          lng: c.lng,
        };
      }),
      skipDuplicates: true,
    });
    const stateRows = await prisma.location.findMany({
      where: { level: LocationLevel.STATE, externalCode: { startsWith: "in:lgd-state:" } },
      select: { id: true, externalCode: true },
    });
    const stateIdByCode = new Map<string, string>();
    for (const r of stateRows) {
      if (r.externalCode) stateIdByCode.set(r.externalCode.replace("in:lgd-state:", ""), r.id);
    }

    // Insert DISTRICTs
    const districtBatch = [...districts.entries()]
      .map(([code, d]) => {
        const parentId = d.parentCode ? stateIdByCode.get(d.parentCode) : undefined;
        if (!parentId) return null;
        const c = avgCoord(d);
        return {
          name: d.name,
          level: LocationLevel.DISTRICT,
          parentId,
          externalCode: `in:lgd-district:${code}`,
          lat: c.lat,
          lng: c.lng,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    await prisma.location.createMany({ data: districtBatch, skipDuplicates: true });
    const districtRows = await prisma.location.findMany({
      where: { level: LocationLevel.DISTRICT, externalCode: { startsWith: "in:lgd-district:" } },
      select: { id: true, externalCode: true },
    });
    const districtIdByCode = new Map<string, string>();
    for (const r of districtRows) {
      if (r.externalCode) districtIdByCode.set(r.externalCode.replace("in:lgd-district:", ""), r.id);
    }

    // Insert MANDALs
    const mandalBatch = [...mandals.entries()]
      .map(([code, m]) => {
        const parentId = m.parentCode ? districtIdByCode.get(m.parentCode) : undefined;
        if (!parentId) return null;
        const c = avgCoord(m);
        return {
          name: m.name,
          level: LocationLevel.MANDAL,
          parentId,
          externalCode: `in:lgd-mandal:${code}`,
          lat: c.lat,
          lng: c.lng,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    for (let i = 0; i < mandalBatch.length; i += BATCH_SIZE) {
      await prisma.location.createMany({
        data: mandalBatch.slice(i, i + BATCH_SIZE),
        skipDuplicates: true,
      });
    }
    const mandalRows = await prisma.location.findMany({
      where: { level: LocationLevel.MANDAL, externalCode: { startsWith: "in:lgd-mandal:" } },
      select: { id: true, externalCode: true },
    });
    const mandalIdByCode = new Map<string, string>();
    for (const r of mandalRows) {
      if (r.externalCode) mandalIdByCode.set(r.externalCode.replace("in:lgd-mandal:", ""), r.id);
    }

    console.log(
      `[lgd-zip] Inserted parents: STATE=${stateIdByCode.size}, DISTRICT=${districtIdByCode.size}, MANDAL=${mandalIdByCode.size}`,
    );

    // Pass 2: stream LOCALITY + PINCODE rows in batches
    console.log("[lgd-zip] Pass 2: importing localities and PIN codes in batches...");
    type PendingLoc = {
      name: string;
      level: LocationLevel;
      parentId: string;
      externalCode: string;
      postalCode: string | null;
      lat: number | null;
      lng: number | null;
    };
    type PendingPin = {
      locExt: string;
      pin: string;
      lat: number | null;
      lng: number | null;
    };

    let locBuf: PendingLoc[] = [];
    let pinBuf: PendingPin[] = [];
    let locInserted = 0;
    let pinInserted = 0;
    const seenLocExt = new Set<string>();
    const seenPinExt = new Set<string>();

    async function flushBatch() {
      if (locBuf.length === 0) return;
      const res = await prisma.location.createMany({
        data: locBuf,
        skipDuplicates: true,
      });
      locInserted += res.count;

      if (!skipPincodes && pinBuf.length > 0) {
        const exts = [...new Set(pinBuf.map((p) => p.locExt))];
        const locs = await prisma.location.findMany({
          where: { externalCode: { in: exts } },
          select: { id: true, externalCode: true },
        });
        const idByExt = new Map<string, string>();
        for (const l of locs) {
          if (l.externalCode) idByExt.set(l.externalCode, l.id);
        }
        const pinRows = pinBuf
          .map((p) => {
            const parentId = idByExt.get(p.locExt);
            if (!parentId) return null;
            return {
              name: p.pin,
              level: LocationLevel.PINCODE,
              parentId,
              postalCode: p.pin,
              externalCode: `in:lgd-pin:${p.locExt}:${p.pin}`,
              lat: p.lat,
              lng: p.lng,
            };
          })
          .filter((x): x is NonNullable<typeof x> => x !== null);

        if (pinRows.length > 0) {
          const pres = await prisma.location.createMany({
            data: pinRows,
            skipDuplicates: true,
          });
          pinInserted += pres.count;
        }
      }

      locBuf = [];
      pinBuf = [];
    }

    {
      const rl = readline.createInterface({
        input: createReadStream(flatCsvPath, { encoding: "utf8" }),
        crlfDelay: Infinity,
      });
      let first = true;
      let processed = 0;
      for await (const line of rl) {
        if (!line) continue;
        if (first) {
          first = false;
          continue;
        }
        processed++;
        const parts = parseCsvLine(line);
        const locality = parts[colIdx.locality]?.trim();
        if (!locality) continue;
        const district = parts[colIdx.district]?.trim();
        const mandal = parts[colIdx.mandal]?.trim();
        const state = parts[colIdx.state]?.trim();
        const stateCode = parts[colIdx.stateCode]?.trim() || state;
        const districtCode = parts[colIdx.districtCode]?.trim() || `${stateCode}:${district}`;
        const mandalCode = parts[colIdx.mandalCode]?.trim() || `${districtCode}:${mandal}`;
        const parentId = mandalCode ? mandalIdByCode.get(mandalCode) : undefined;
        if (!parentId) continue;

        const locCode = parts[colIdx.localityCode]?.trim() || `${mandalCode}:${locality.toLowerCase()}`;
        const locExt = `in:lgd-locality:${locCode}`;
        const rawPin = parts[colIdx.pincode]?.trim() || "";
        const pin = /^\d{6}$/.test(rawPin) ? rawPin : null;
        const lat = parseCoord(parts[colIdx.lat]);
        const lng = parseCoord(parts[colIdx.lng]);

        if (!seenLocExt.has(locExt)) {
          seenLocExt.add(locExt);
          locBuf.push({
            name: locality,
            level: LocationLevel.LOCALITY,
            parentId,
            externalCode: locExt,
            postalCode: pin,
            lat,
            lng,
          });
        }
        if (pin && !skipPincodes) {
          const pinKey = `${locExt}:${pin}`;
          if (!seenPinExt.has(pinKey)) {
            seenPinExt.add(pinKey);
            pinBuf.push({ locExt, pin, lat, lng });
          }
        }

        if (locBuf.length >= BATCH_SIZE) {
          await flushBatch();
          if (processed % 100_000 < BATCH_SIZE) {
            console.log(`  ...processed ${processed}/${totalRows} rows (localities=${locInserted}, pins=${pinInserted})`);
          }
        }
      }
      await flushBatch();
    }

    const byLevel = await prisma.$queryRaw<{ level: string; c: bigint; with_coords: bigint }[]>`
      SELECT
        level::text AS level,
        COUNT(*)::bigint AS c,
        COUNT(CASE WHEN lat IS NOT NULL AND lng IS NOT NULL THEN 1 END)::bigint AS with_coords
      FROM "Location"
      GROUP BY level
      ORDER BY level
    `;
    console.log("\n[lgd-zip] Final Location counts:");
    for (const r of byLevel) {
      console.log(`  ${r.level.padEnd(10)} ${String(Number(r.c)).padStart(8)}  (with lat/lng: ${Number(r.with_coords)})`);
    }
  } finally {
    if (tmpDir && existsSync(tmpDir)) {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  }
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error("[lgd-zip] FAILED:", e);
    await prisma.$disconnect();
    process.exit(1);
  });
