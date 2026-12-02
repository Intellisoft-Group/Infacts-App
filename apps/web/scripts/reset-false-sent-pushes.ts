/**
 * Reset auto-push campaigns that were marked sent even when FCM may have failed
 * (legacy attempted>0 rule). Sets status back to pending so publish-due retries.
 *
 *   cd apps/web && npx tsx scripts/reset-false-sent-pushes.ts
 *   cd apps/web && npx tsx scripts/reset-false-sent-pushes.ts --apply
 */
import { PrismaClient } from "@prisma/client";
import { loadEnvFile } from "../src/lib/load-env";

loadEnvFile();

const prisma = new PrismaClient();
const apply = process.argv.includes("--apply");

async function main() {
  const rows = await prisma.pushCampaign.findMany({
    where: { id: { startsWith: "auto-push-" }, status: "sent" },
    select: { id: true, storyId: true, sentAt: true, createdAt: true },
    orderBy: { createdAt: "desc" },
    take: 500,
  });

  console.log(`[reset-false-sent] candidates=${rows.length} apply=${apply}`);
  for (const row of rows.slice(0, 30)) {
    console.log(`  ${row.id} story=${row.storyId ?? "?"} sentAt=${row.sentAt?.toISOString() ?? "null"}`);
  }
  if (rows.length > 30) console.log(`  … +${rows.length - 30} more`);

  if (!apply) {
    console.log("Dry-run only. Re-run with --apply to set status=pending.");
    return;
  }

  const result = await prisma.pushCampaign.updateMany({
    where: { id: { startsWith: "auto-push-" }, status: "sent" },
    data: { status: "pending", sentAt: null },
  });
  console.log(`[done] reset ${result.count} campaigns to pending`);
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
