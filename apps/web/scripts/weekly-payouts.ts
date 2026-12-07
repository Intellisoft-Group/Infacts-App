/**
 * Monday payout batch job — run via cron on Hostinger:
 *   0 9 * * 1 cd /var/www/infacts/apps/web && npx tsx scripts/weekly-payouts.ts
 *
 * Rules (design tokens): ₹10 / 1k views, min ₹100, Monday payouts.
 */
import { PrismaClient } from "@prisma/client";
import { assertCronAllowed } from "../src/lib/cron-guard";
import { tokens } from "../src/lib/tokens";

const prisma = new PrismaClient();

async function main() {
  assertCronAllowed();
  const now = new Date();
  if (now.getDay() !== 1 && process.env.FORCE_PAYOUT !== "true") {
    console.log("Not Monday — set FORCE_PAYOUT=true to run anyway. Exiting.");
    return;
  }

  const unpaid = await prisma.earning.groupBy({
    by: ["userId"],
    where: { payoutBatchId: null },
    _sum: { amountInr: true },
  });

  const eligible = unpaid.filter(
    (u) => (u._sum.amountInr ?? 0) >= tokens.pay.minPayoutINR
  );

  if (eligible.length === 0) {
    console.log("No eligible payouts.");
    return;
  }

  const totalInr = eligible.reduce((s, u) => s + (u._sum.amountInr ?? 0), 0);
  const weekOf = new Date(now);
  weekOf.setHours(0, 0, 0, 0);

  const batch = await prisma.payoutBatch.create({
    data: {
      status: "PENDING",
      totalInr,
      weekOf,
      notes: `Auto batch for ${eligible.length} contributors`,
    },
  });

  for (const row of eligible) {
    await prisma.earning.updateMany({
      where: { userId: row.userId, payoutBatchId: null },
      data: { payoutBatchId: batch.id },
    });
  }

  console.log(
    `Created payout batch ${batch.id}: ₹${totalInr.toFixed(2)} across ${eligible.length} contributors`
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
