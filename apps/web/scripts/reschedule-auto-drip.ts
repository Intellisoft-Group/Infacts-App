/**
 * Pull all AUTO_RSS SCHEDULED stories to now so publish-due drains them at
 * PUBLISH_DUE_LIMIT (default 5) per minute — no future-dated slot chain.
 *
 *   cd apps/web && npx tsx scripts/reschedule-auto-drip.ts
 *   cd apps/web && npx tsx scripts/reschedule-auto-drip.ts --apply
 */
import { PrismaClient } from "@prisma/client";
import { loadEnvFile } from "../src/lib/load-env";

loadEnvFile();

const prisma = new PrismaClient();
const apply = process.argv.includes("--apply");

async function main() {
  const rows = await prisma.story.findMany({
    where: { origin: "AUTO_RSS", status: "SCHEDULED" },
    orderBy: [{ scheduledAt: "asc" }, { id: "asc" }],
    select: { id: true, scheduledAt: true },
  });

  const now = new Date();
  const limit = Number(process.env.PUBLISH_DUE_LIMIT ?? 5);
  console.log(
    `[reschedule-auto-drip] count=${rows.length} scheduledAt=now apply=${apply} ` +
      `(drain ~${Math.max(1, Math.ceil(rows.length / Math.max(1, limit)))} min at PUBLISH_DUE_LIMIT=${limit})`,
  );

  for (const row of rows) {
    const prev = row.scheduledAt?.toISOString() ?? "null";
    console.log(`  ${row.id.slice(0, 10)}… ${prev} → ${now.toISOString()}`);
    if (apply) {
      await prisma.story.update({
        where: { id: row.id },
        data: { scheduledAt: now },
      });
    }
  }

  if (!apply) {
    console.log("Dry-run only. Re-run with --apply to set all SCHEDULED AUTO_RSS to now.");
  } else {
    console.log(`[done] set ${rows.length} AUTO_RSS stories to scheduledAt=now`);
  }
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
