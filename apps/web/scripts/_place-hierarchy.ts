/**
 * Shared helpers so every import script keeps State → District → Mandal → Town/Village (LOCALITY).
 * PINCODE is never a news place (search-only; parent should be a LOCALITY when present).
 */
import type { PrismaClient } from "@prisma/client";

export function placeCode(...parts: string[]) {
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

/** Ensure each district has a "{Name} area" fallback mandal for towns without an LGD match. */
export async function ensureFallbackMandal(
  prisma: PrismaClient,
  districtId: string,
  districtName: string,
  dry = false
): Promise<string> {
  const name = `${districtName} area`;
  const externalCode = placeCode("in", "mandal", "fallback", districtId);
  if (dry) return `dry-${externalCode}`;
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    INSERT INTO "Location" (id, name, level, "externalCode", "parentId", "createdAt")
    VALUES (
      md5(random()::text || clock_timestamp()::text),
      ${name},
      'MANDAL'::"LocationLevel",
      ${externalCode},
      ${districtId},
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
