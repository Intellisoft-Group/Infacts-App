/**
 * Strip &zwnj; / zero-width chars from existing story editions (all languages).
 *
 *   cd apps/web && npx tsx scripts/cleanup-zwnj.ts
 *   cd apps/web && npx tsx scripts/cleanup-zwnj.ts --apply
 */
import { PrismaClient } from "@prisma/client";
import { scrubSourceText } from "../src/lib/ingest/summary";

const prisma = new PrismaClient();
const apply = process.argv.includes("--apply");

const DIRTY = /&zwnj;|&zwj;|&lrm;|&rlm;|&shy;|&#(?:8203|8204|8205|65279);|[\u200B-\u200D\uFEFF\u00AD]/i;

async function main() {
  const editions = await prisma.storyEdition.findMany({
    select: { id: true, language: true, headline: true, body: true, storyId: true },
  });

  let dirty = 0;
  for (const e of editions) {
    if (!DIRTY.test(e.headline) && !DIRTY.test(e.body)) continue;
    dirty += 1;
    const headline = scrubSourceText(e.headline);
    const body = scrubSourceText(e.body);
    console.log(`[${e.language}] ${e.storyId.slice(-8)}  ${e.headline.slice(0, 60)}`);
    if (apply) {
      await prisma.storyEdition.update({
        where: { id: e.id },
        data: {
          headline,
          body,
          wordCount: body.trim().split(/\s+/).filter(Boolean).length,
        },
      });
    }
  }

  console.log(
    apply ? `[done] cleaned ${dirty} edition(s)` : `[dry-run] ${dirty} edition(s) need cleanup — re-run with --apply`
  );
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
