/**
 * One-shot India place catalog load:
 *   1) states + districts + GeoNames towns
 *   2) LGD sub-districts as MANDAL + reparent localities under mandals
 *   3) LGD villages as LOCALITY (Town/Village) under mandals
 *   4) India Post PIN → LOCALITY + PINCODE rows (PIN search-only; not a news place)
 *   5) second mandal reparent (PIN towns may land under fallbacks)
 *   6) bind OneIndia state/city desks to Location ids
 *   7) dedupe LOCALITY spelling clusters
 *
 *   cd apps/web && npm run db:import-places-all
 *   cd apps/web && npm run db:import-places-all -- --fresh   # wipe Location table first
 *
 * Long-running — prefer tmux/screen on the VPS.
 */
import { spawnSync } from "child_process";
import { join } from "path";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const ROOT = join(__dirname, "..");
const fresh = process.argv.includes("--fresh");

function run(script: string, args: string[] = []) {
  console.log(`\n=== ${script}${args.length ? " " + args.join(" ") : ""} ===\n`);
  const r = spawnSync("npx", ["tsx", join("scripts", script), ...args], {
    cwd: ROOT,
    stdio: "inherit",
    env: process.env,
    shell: true,
  });
  if (r.status !== 0) {
    throw new Error(`${script} failed with exit ${r.status}`);
  }
}

async function printCounts() {
  const rows = await prisma.$queryRaw<{ level: string; c: bigint }[]>`
    SELECT level::text AS level, COUNT(*)::bigint AS c
    FROM "Location"
    GROUP BY level
    ORDER BY level
  `;
  const total = rows.reduce((n, r) => n + Number(r.c), 0);
  console.log("\n=== Location counts ===");
  for (const r of rows) {
    console.log(`  ${r.level.padEnd(10)} ${Number(r.c)}`);
  }
  console.log(`  ${"TOTAL".padEnd(10)} ${total}`);
}

async function main() {
  if (fresh) {
    console.log("\n=== fresh: wipe all existing places first ===\n");
    run("wipe-all-places.ts", ["--apply"]);
  }
  run("import-india-locations.ts");
  run("import-india-mandals.ts");
  run("import-india-villages.ts");
  run("import-india-pincodes.ts");
  // PIN towns may land under fallbacks — reparent again onto named LGD mandals.
  run("import-india-mandals.ts");
  run("bind-oneindia-locations.ts");
  run("dedupe-towns.ts", ["--apply"]);
  await printCounts();
  console.log("\nAll places import finished (State → District → Mandal → Town/Village + PIN).");
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
