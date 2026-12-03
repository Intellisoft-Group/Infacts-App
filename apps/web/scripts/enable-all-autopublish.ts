/**
 * Turn on auto-publish for every active feed (no desk review).
 *
 *   cd apps/web && npx tsx scripts/enable-all-autopublish.ts
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const result = await prisma.sourceFeed.updateMany({
    where: { active: true },
    data: {
      trusted: true,
      autoPublish: true,
      searchImageFallback: true,
    },
  });
  console.log(`[ok] trusted+autoPublish on ${result.count} active feed(s)`);

  const byLang = await prisma.sourceFeed.groupBy({
    by: ["language"],
    where: { active: true, autoPublish: true },
    _count: true,
  });
  for (const row of byLang.sort((a, b) => a.language.localeCompare(b.language))) {
    console.log(`  ${row.language}: ${row._count}`);
  }

  const stillOff = await prisma.sourceFeed.count({
    where: { active: true, autoPublish: false },
  });
  if (stillOff) {
    console.warn(`[warn] ${stillOff} active feed(s) still have autoPublish=false`);
  }
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
