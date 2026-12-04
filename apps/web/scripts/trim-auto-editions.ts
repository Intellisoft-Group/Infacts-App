/**
 * Trim AUTO_RSS editions to the Telugu-safe combined grapheme card budget
 * (headline+body+spaces; see MAX_CARD_GRAPHEMES in card-budget.ts).
 *
 *   cd apps/web && npx tsx scripts/trim-auto-editions.ts
 *   cd apps/web && npx tsx scripts/trim-auto-editions.ts --apply
 *
 * Run with --apply on the VPS after deploying a new grapheme cap.
 */
import { PrismaClient } from "@prisma/client";
import { wordCount } from "../src/lib/api";
import {
  combinedGraphemeLength,
  fitCardEdition,
  MAX_CARD_GRAPHEMES,
  MAX_CARD_WORDS,
} from "../src/lib/card-budget";
import { loadEnvFile } from "../src/lib/load-env";

loadEnvFile();

const prisma = new PrismaClient();
const apply = process.argv.includes("--apply");

async function main() {
  const rows = await prisma.storyEdition.findMany({
    where: { story: { origin: "AUTO_RSS" } },
    select: {
      id: true,
      language: true,
      headline: true,
      body: true,
      storyId: true,
    },
  });

  let over = 0;
  let changed = 0;
  for (const row of rows) {
    const before = combinedGraphemeLength(row.headline, row.body);
    if (before <= MAX_CARD_GRAPHEMES) continue;
    over += 1;
    const next = fitCardEdition(row.headline, row.body, {
      maxWords: MAX_CARD_WORDS,
      maxGraphemes: MAX_CARD_GRAPHEMES,
      language: row.language,
    });
    const after = combinedGraphemeLength(next.headline, next.body);
    console.log(
      `  ${row.storyId.slice(0, 10)}… ${row.language} ${before} → ${after} chars`,
    );
    if (apply) {
      await prisma.storyEdition.update({
        where: { id: row.id },
        data: {
          headline: next.headline,
          body: next.body,
          wordCount: wordCount(next.body),
        },
      });
      changed += 1;
    }
  }

  console.log(
    `[trim-auto-editions] scanned=${rows.length} over=${over} maxGraphemes=${MAX_CARD_GRAPHEMES} apply=${apply}` +
      (apply ? ` updated=${changed}` : " (dry-run; re-run with --apply)"),
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
