import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { ApiError, readBody, wrap } from "@/lib/http";
import { requireStaff } from "@/lib/admin-guard";
import { assertLocationHierarchy } from "@/lib/admin-resources";

export const dynamic = "force-dynamic";

type Level = "STATE" | "DISTRICT" | "MANDAL" | "LOCALITY";
const LEVELS = new Set(["STATE", "DISTRICT", "MANDAL", "LOCALITY"]);

/**
 * POST { csv: string } — rows: level,name,parentName?,nameTe?,nameHi?,nameTa?,lat?,lng?
 * parentName matches an existing place of the correct parent level (case-insensitive).
 */
export const POST = wrap(async (req) => {
  await requireStaff(req, "settings", "edit");
  const b = await readBody(req);
  const csv = typeof b.csv === "string" ? b.csv : "";
  if (!csv.trim()) throw new ApiError("csv required", 422);

  const lines = csv
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"));
  if (!lines.length) throw new ApiError("No rows", 422);

  const header = lines[0].toLowerCase();
  const hasHeader = header.includes("level") && header.includes("name");
  const rows = (hasHeader ? lines.slice(1) : lines).map(parseRow).filter(Boolean) as {
    level: Level;
    name: string;
    parentName?: string;
    nameTe?: string;
    nameHi?: string;
    nameTa?: string;
    lat?: number;
    lng?: number;
  }[];

  let created = 0;
  const errors: string[] = [];

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    try {
      let parentId: string | null = null;
      if (r.level !== "STATE") {
        if (!r.parentName) throw new Error("parentName required");
        const parentLevel = r.level === "DISTRICT" ? "STATE" : r.level === "MANDAL" ? "DISTRICT" : "MANDAL";
        const parent = await prisma.location.findFirst({
          where: { level: parentLevel, name: { equals: r.parentName, mode: "insensitive" } },
        });
        if (!parent) throw new Error(`parent “${r.parentName}” (${parentLevel}) not found`);
        parentId = parent.id;
      }
      await assertLocationHierarchy({ level: r.level, parentId });
      const exists = await prisma.location.findFirst({
        where: { name: { equals: r.name, mode: "insensitive" }, parentId, level: r.level },
      });
      if (exists) continue;
      await prisma.location.create({
        data: {
          name: r.name,
          nameTe: r.nameTe ?? null,
          nameHi: r.nameHi ?? null,
          nameTa: r.nameTa ?? null,
          level: r.level,
          parentId,
          lat: r.lat ?? null,
          lng: r.lng ?? null,
        },
      });
      created++;
    } catch (e) {
      errors.push(`Row ${i + 1} (${r.name}): ${(e as Error).message}`);
    }
  }

  return json({ created, skipped: rows.length - created - errors.length, errors: errors.slice(0, 20) });
});

function parseRow(line: string) {
  const cols = splitCsv(line);
  if (cols.length < 2) return null;
  const level = cols[0].trim().toUpperCase();
  if (!LEVELS.has(level)) return null;
  const name = cols[1]?.trim();
  if (!name) return null;
  const parentName = cols[2]?.trim() || undefined;
  const nameTe = cols[3]?.trim() || undefined;
  const nameHi = cols[4]?.trim() || undefined;
  const nameTa = cols[5]?.trim() || undefined;
  const lat = cols[6] ? Number(cols[6]) : undefined;
  const lng = cols[7] ? Number(cols[7]) : undefined;
  return {
    level: level as Level,
    name,
    parentName,
    nameTe,
    nameHi,
    nameTa,
    lat: Number.isFinite(lat) ? lat : undefined,
    lng: Number.isFinite(lng) ? lng : undefined,
  };
}

function splitCsv(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      q = !q;
      continue;
    }
    if (c === "," && !q) {
      out.push(cur);
      cur = "";
      continue;
    }
    cur += c;
  }
  out.push(cur);
  return out;
}
