/**
 * Phase A schema check: Campaign.creative, AdLead, FcmToken.activeOnFeedAt.
 * Run: npx tsx scripts/check-schema-audit.ts
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const checks: { name: string; ok: boolean; detail: string }[] = [];

  try {
    await prisma.$queryRawUnsafe(`SELECT creative FROM "Campaign" LIMIT 0`);
    checks.push({ name: "Campaign.creative", ok: true, detail: "column present" });
  } catch (e) {
    checks.push({ name: "Campaign.creative", ok: false, detail: (e as Error).message });
  }

  try {
    await prisma.$queryRawUnsafe(`SELECT 1 FROM "AdLead" LIMIT 0`);
    checks.push({ name: "AdLead table", ok: true, detail: "table present" });
  } catch (e) {
    checks.push({ name: "AdLead table", ok: false, detail: (e as Error).message });
  }

  try {
    await prisma.$queryRawUnsafe(`SELECT "activeOnFeedAt" FROM "FcmToken" LIMIT 0`);
    checks.push({ name: "FcmToken.activeOnFeedAt", ok: true, detail: "column present" });
  } catch (e) {
    checks.push({ name: "FcmToken.activeOnFeedAt", ok: false, detail: (e as Error).message });
  }

  for (const c of checks) {
    console.log(`${c.ok ? "OK" : "MISSING"}  ${c.name} — ${c.detail}`);
  }
  const failed = checks.filter((c) => !c.ok);
  if (failed.length) {
    console.error(`\n${failed.length} schema gap(s). Apply prisma migrate deploy or db push on this database.`);
    process.exitCode = 1;
  } else {
    console.log("\nAll audit schema pieces present.");
  }
}

main()
  .catch((e) => {
    console.error("DB unreachable or Prisma error:", (e as Error).message);
    console.error(
      "Migrations on disk: 20261204103000_campaign_creative_adleads, 20261203090000_fcm_active_on_feed — run db push / migrate deploy when DB is up.",
    );
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
