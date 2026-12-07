/**
 * Tamil feeds are no longer a product language (en/te/hi only).
 * This script only deactivates any existing OneIndia Tamil feeds.
 *
 *   cd apps/web && npx tsx scripts/seed-oneindia-tamil-feeds.ts
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const result = await prisma.sourceFeed.updateMany({
    where: { language: "ta" },
    data: { active: false, autoPublish: false },
  });
  console.log(`[ok] deactivated ${result.count} Tamil feed(s) — product langs are en/te/hi only`);
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
