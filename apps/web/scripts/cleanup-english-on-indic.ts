/**
 * Clear review backlog: reject IN_REVIEW stories on te/hi/ta feeds whose card body is English/Latin.
 *
 *   cd apps/web && npx tsx scripts/cleanup-english-on-indic.ts
 *   cd apps/web && npx tsx scripts/cleanup-english-on-indic.ts --apply
 */
import { PrismaClient } from "@prisma/client";
import { isNativeCard } from "../src/lib/ingest/language-match";

const prisma = new PrismaClient();
const apply = process.argv.includes("--apply");

async function main() {
  const stories = await prisma.story.findMany({
    where: {
      status: "IN_REVIEW",
      sourceFeed: { language: { in: ["te", "hi", "ta"] } },
    },
    include: {
      editions: true,
      sourceFeed: { select: { language: true, name: true } },
    },
    take: 2000,
  });

  let bad = 0;
  for (const s of stories) {
    const lang = (s.sourceFeed?.language || "te").toLowerCase();
    const ed = s.editions.find((e) => e.language === lang) || s.editions[0];
    if (!ed) continue;
    if (isNativeCard(lang, ed.headline, ed.body)) continue;
    bad += 1;
    console.log(`[bad] ${lang} ${s.id.slice(-8)}  ${ed.headline.slice(0, 80)}`);
    if (apply) {
      await prisma.story.update({
        where: { id: s.id },
        data: {
          status: "REJECTED",
          rejectedReason: "Auto-cleanup: English/meta text on Indic feed",
        },
      });
    }
  }

  console.log(
    apply
      ? `[done] rejected ${bad} English-on-Indic article(s) from review`
      : `[dry-run] ${bad} English-on-Indic article(s) would be rejected — re-run with --apply`
  );
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
