/**
 * Idempotent: set active=false on OneIndia columnist / opinion / partner / motivational feeds.
 *
 *   cd apps/web && npx tsx scripts/deactivate-oneindia-exclusives.ts
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const PATHS = [
  "tamil-columnists-fb.xml",
  "tamil-partner-content-fb.xml",
  "partner-content-fb.xml",
  "hindi-opinion-fb.xml",
  "hindi-motivational-stories-fb.xml",
  "hindi-partner-content-fb.xml",
];

async function main() {
  const feeds = await prisma.sourceFeed.findMany({
    where: {
      OR: PATHS.map((p) => ({ feedUrl: { endsWith: p } })),
    },
    select: { id: true, name: true, feedUrl: true, language: true, active: true },
  });

  for (const f of feeds) {
    if (!f.active) {
      console.log(`[already off] ${f.language} ${f.name}`);
      continue;
    }
    await prisma.sourceFeed.update({ where: { id: f.id }, data: { active: false } });
    console.log(`[deactivated] ${f.language} ${f.name}  ${f.feedUrl}`);
  }
  console.log(`Done. matched=${feeds.length}`);
}

main()
  .then(() => prisma.$disconnect())
  .then(() => process.exit(0))
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
