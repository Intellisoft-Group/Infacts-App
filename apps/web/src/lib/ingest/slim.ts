import { Prisma } from "@prisma/client";
import { prisma } from "../prisma";

/**
 * Drop heavy original article text after processing.
 * Keep fingerprint / URLs / status so the same RSS item is not re-queued.
 */
export function ingestSlimFields(): Prisma.IngestItemUncheckedUpdateInput {
  return {
    rawBody: null,
    rawSummary: null,
    sourcePayload: Prisma.DbNull,
  };
}

export function withIngestSlimmed(
  data: Prisma.IngestItemUncheckedUpdateInput,
): Prisma.IngestItemUncheckedUpdateInput {
  return { ...data, ...ingestSlimFields() };
}

/**
 * Backfill: clear leftover bodies on already-processed rows.
 * Safe for DONE / SKIPPED / PUBLISHED / SCHEDULED / IN_REVIEW — not PENDING/FAILED.
 */
export async function slimStaleIngestBodies(limit = 500) {
  const take = Math.min(Math.max(1, Math.floor(limit)), 2000);
  const rows = await prisma.ingestItem.findMany({
    where: {
      processedAt: { not: null },
      ingestStatus: { notIn: ["PENDING", "FAILED"] },
      OR: [{ rawBody: { not: null } }, { rawSummary: { not: null } }],
    },
    orderBy: { processedAt: "asc" },
    take,
    select: { id: true },
  });
  if (!rows.length) return { scanned: 0, slimmed: 0 };

  const result = await prisma.ingestItem.updateMany({
    where: { id: { in: rows.map((r) => r.id) } },
    data: {
      rawBody: null,
      rawSummary: null,
      sourcePayload: Prisma.DbNull,
    },
  });
  return { scanned: rows.length, slimmed: result.count };
}
