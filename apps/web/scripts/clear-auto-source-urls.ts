/**
 * Clear Story.sourceUrl on AUTO_RSS stories so Reader drops "Read full story"
 * unless desk sets a link manually later.
 *
 *   cd apps/web && npm run db:clear-auto-source-urls
 *   cd apps/web && npm run db:clear-auto-source-urls -- --apply
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const apply = process.argv.includes("--apply");

async function main() {
  const count = await prisma.story.count({
    where: { origin: "AUTO_RSS", sourceUrl: { not: null } },
  });
  console.log(`[auto-sourceUrl] AUTO_RSS stories with sourceUrl: ${count}`);

  if (!apply) {
    console.log("Dry-run only. Re-run with --apply to clear these links.");
    return;
  }

  const result = await prisma.story.updateMany({
    where: { origin: "AUTO_RSS", sourceUrl: { not: null } },
    data: { sourceUrl: null },
  });
  console.log(`[done] cleared sourceUrl on ${result.count} AUTO_RSS stor(ies)`);
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
