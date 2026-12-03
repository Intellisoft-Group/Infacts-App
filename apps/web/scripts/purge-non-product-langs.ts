/**
 * Deactivate Tamil/Kannada (and any non en/te/hi) news feeds; skip pending ingest;
 * pull ta/kn-only SCHEDULED stories out of drip; delete ta/kn story editions.
 *
 *   cd apps/web && npm run db:purge-non-product-langs
 */
import { PrismaClient } from "@prisma/client";
import { LANGUAGES } from "../src/lib/stories";

const prisma = new PrismaClient();
const keep = [...LANGUAGES];

async function main() {
  const feeds = await prisma.sourceFeed.updateMany({
    where: { language: { notIn: keep } },
    data: { active: false, autoPublish: false },
  });
  console.log(`[feeds] deactivated non-product language feeds: ${feeds.count}`);

  const ingest = await prisma.ingestItem.updateMany({
    where: {
      language: { notIn: keep },
      OR: [{ ingestStatus: "PENDING" }, { ingestStatus: "FAILED" }],
    },
    data: {
      ingestStatus: "SKIPPED",
      publishStatus: "SKIPPED",
      processedAt: new Date(),
      lastError: "unsupported_language",
    },
  });
  console.log(`[ingest] skipped pending/failed non-product items: ${ingest.count}`);

  const editions = await prisma.storyEdition.deleteMany({
    where: { language: { notIn: keep } },
  });
  console.log(`[editions] deleted non-product language editions: ${editions.count}`);

  // SCHEDULED stories that no longer have any product-language edition → out of drip
  const orphanScheduled = await prisma.story.findMany({
    where: {
      status: "SCHEDULED",
      editions: { none: { language: { in: keep } } },
    },
    select: { id: true },
  });
  if (orphanScheduled.length) {
    await prisma.story.updateMany({
      where: { id: { in: orphanScheduled.map((s) => s.id) } },
      data: { status: "IN_REVIEW", scheduledAt: null },
    });
  }
  console.log(`[stories] SCHEDULED without product edition → IN_REVIEW: ${orphanScheduled.length}`);

  const byLang = await prisma.sourceFeed.groupBy({
    by: ["language", "active"],
    _count: true,
  });
  for (const row of byLang.sort((a, b) => a.language.localeCompare(b.language))) {
    console.log(`  feed ${row.language} active=${row.active}: ${row._count}`);
  }
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
