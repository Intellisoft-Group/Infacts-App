/**
 * Trim AUTO_RSS editions whose headline+body exceed the combined 60-word card budget.
 * Trims body first, then headline if needed.
 *
 *   cd apps/web && npx tsx scripts/trim-auto-editions.ts
 *   cd apps/web && npx tsx scripts/trim-auto-editions.ts --apply
 */
import { PrismaClient } from "@prisma/client";
import { editionWordTotal, wordCount } from "../src/lib/api";
import { loadEnvFile } from "../src/lib/load-env";
import { MAX_BODY_WORDS } from "../src/lib/stories";

loadEnvFile();

const prisma = new PrismaClient();
const apply = process.argv.includes("--apply");
const MAX = MAX_BODY_WORDS;

function trimWords(text: string, limit: number) {
  const w = text.trim().split(/\s+/).filter(Boolean);
  if (w.length <= limit) return text.trim();
  if (limit <= 0) return "";
  return `${w.slice(0, limit).join(" ").replace(/[,:;.\-–—|]+$/u, "")}.`;
}

function fitCombined(headline: string, body: string): { headline: string; body: string } {
  let h = headline.trim();
  let b = body.trim();
  const maxHead = Math.min(12, Math.max(4, Math.floor(MAX * 0.25)));
  if (wordCount(h) > maxHead) h = trimWords(h, maxHead).replace(/\.$/, "");
  const bodyBudget = Math.max(8, MAX - wordCount(h));
  if (wordCount(b) > bodyBudget) b = trimWords(b, bodyBudget);
  while (editionWordTotal(h, b) > MAX && wordCount(b) > 8) {
    b = trimWords(b, wordCount(b) - 1);
  }
  while (editionWordTotal(h, b) > MAX && wordCount(h) > 4) {
    h = trimWords(h, wordCount(h) - 1).replace(/\.$/, "");
  }
  return { headline: h, body: b };
}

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
    const total = editionWordTotal(row.headline, row.body);
    if (total <= MAX) continue;
    over += 1;
    const next = fitCombined(row.headline, row.body);
    const nextTotal = editionWordTotal(next.headline, next.body);
    console.log(
      `  ${row.storyId.slice(0, 10)}… ${row.language} ${total} → ${nextTotal} words`,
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
    `[trim-auto-editions] scanned=${rows.length} over=${over} apply=${apply}` +
      (apply ? ` updated=${changed}` : " (dry-run; re-run with --apply)"),
  );
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
