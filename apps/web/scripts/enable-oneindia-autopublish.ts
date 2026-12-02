/**
 * Soft launch: mark OneIndia feeds trusted + autoPublish.
 *
 *   cd apps/web && npx tsx scripts/enable-oneindia-autopublish.ts
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const pubs = await prisma.sourcePublisher.findMany({
    where: { name: { contains: "OneIndia", mode: "insensitive" } },
    select: { id: true, name: true },
  });
  if (!pubs.length) {
    console.log("No OneIndia publisher found — run db:seed-oneindia-* first");
    return;
  }
  const ids = pubs.map((p) => p.id);
  const result = await prisma.sourceFeed.updateMany({
    where: { publisherId: { in: ids }, active: true },
    data: {
      trusted: true,
      autoPublish: true,
      searchImageFallback: true,
      pollMinutes: 5,
    },
  });
  console.log(`[ok] trusted+autoPublish on ${result.count} active OneIndia feed(s)`);
  const byLang = await prisma.sourceFeed.groupBy({
    by: ["language"],
    where: { publisherId: { in: ids }, active: true, autoPublish: true },
    _count: true,
  });
  for (const row of byLang.sort((a, b) => a.language.localeCompare(b.language))) {
    console.log(`  ${row.language}: ${row._count}`);
  }
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
