/**
 * Delete every Location row (and place-bound local essentials).
 * Nulls location FKs on users / stories / feeds / ingest / tasks first.
 * Does NOT delete stories, media, brand assets, users, or staff.
 *
 * Prefer wiping articles first if you do not want orphaned story.locationId nulls left from old places:
 *   npm run db:reset-articles -- --apply
 * then:
 *   npm run db:wipe-places
 *   npm run db:wipe-places -- --apply
 */
import { readFileSync, existsSync } from "fs";
import { resolve } from "path";
import { PrismaClient } from "@prisma/client";

function loadEnvFile() {
  const path = resolve(process.cwd(), ".env");
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const i = t.indexOf("=");
    if (i < 1) continue;
    const key = t.slice(0, i).trim();
    let val = t.slice(i + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = val;
  }
}

loadEnvFile();

const prisma = new PrismaClient();
const apply = process.argv.includes("--apply");

async function main() {
  const byLevel = await prisma.$queryRaw<{ level: string; c: bigint }[]>`
    SELECT level::text AS level, COUNT(*)::bigint AS c
    FROM "Location"
    GROUP BY level
    ORDER BY level
  `;
  const total = byLevel.reduce((n, r) => n + Number(r.c), 0);
  const essentials = await prisma.localEssential.count();

  console.log("[places] Location counts:");
  for (const r of byLevel) console.log(`  ${r.level.padEnd(10)} ${Number(r.c)}`);
  console.log(`  ${"TOTAL".padEnd(10)} ${total}`);
  console.log(`[places] localEssentials=${essentials}`);

  if (!apply) {
    console.log("Dry-run only. Re-run with --apply to delete all places (stories/media/brand untouched).");
    return;
  }

  // Required FK: LocalEssential.locationId
  const essDel = await prisma.localEssential.deleteMany({});
  console.log(`[done] deleted localEssentials=${essDel.count}`);

  await prisma.user.updateMany({ data: { locationId: null } });
  await prisma.story.updateMany({ data: { locationId: null } });
  await prisma.sourceFeed.updateMany({ data: { locationId: null } });
  await prisma.ingestItem.updateMany({ data: { locationId: null } });
  await prisma.task.updateMany({ data: { locationId: null } });

  // Self-referential tree: clear parents, then delete all.
  await prisma.$executeRaw`UPDATE "Location" SET "parentId" = NULL`;
  const locDel = await prisma.location.deleteMany({});
  console.log(`[done] deleted locations=${locDel.count}`);

  const after = await prisma.location.count();
  console.log(`[done] locations remaining=${after}`);
  console.log("Next: npm run db:import-places-all");
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
