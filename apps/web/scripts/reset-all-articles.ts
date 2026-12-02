/**
 * Wipe all news articles + ingest queue, and delete their CDN/local media.
 * Keeps feeds, categories, users, staff, and brand/ app media.
 *
 *   cd apps/web && npx tsx scripts/reset-all-articles.ts
 *   cd apps/web && npx tsx scripts/reset-all-articles.ts --apply
 */
import { readFileSync, existsSync } from "fs";
import { resolve } from "path";
import { PrismaClient } from "@prisma/client";
import { deleteObject } from "../src/lib/media-storage";

/** Load apps/web/.env into process.env when keys are missing (VPS / local CLI). */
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

/** Turn a URL or object key into a storage key; null if empty / unusable. */
function toObjectKey(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let s = raw.trim();
  if (!s) return null;

  // Storage API URL → key after zone
  const storage = s.match(/^https?:\/\/(?:[a-z0-9-]+\.)?storage\.bunnycdn\.com\/[^/]+\/(.+)$/i);
  if (storage?.[1]) s = storage[1];

  // CDN / b-cdn absolute → path
  const abs = s.match(/^https?:\/\/[^/]+\/(.+)$/i);
  if (abs?.[1]) s = abs[1];

  // Desk local /media/... → media/...
  if (s.startsWith("/media/")) s = s.slice(1);
  else if (s.startsWith("/")) s = s.replace(/^\/+/, "");

  s = s.replace(/^\/+/, "").replace(/^media\/media\//, "media/");
  return s || null;
}

function isBrandKey(key: string): boolean {
  return key === "brand" || key.startsWith("brand/");
}

async function collectKeys(): Promise<{ deleteKeys: string[]; brandSkipped: string[] }> {
  const [assets, stories, ingest] = await Promise.all([
    prisma.mediaAsset.findMany({ select: { objectKey: true, url: true } }),
    prisma.story.findMany({ select: { heroUrl: true } }),
    prisma.ingestItem.findMany({ select: { bunnyObjectKey: true, bunnyImageUrl: true } }),
  ]);

  const deleteKeys = new Set<string>();
  const brandSkipped = new Set<string>();

  const consider = (raw: string | null | undefined) => {
    const key = toObjectKey(raw);
    if (!key) return;
    if (isBrandKey(key)) {
      brandSkipped.add(key);
      return;
    }
    deleteKeys.add(key);
  };

  for (const a of assets) {
    consider(a.objectKey);
    consider(a.url);
  }
  for (const s of stories) consider(s.heroUrl);
  for (const i of ingest) {
    consider(i.bunnyObjectKey);
    consider(i.bunnyImageUrl);
  }

  return { deleteKeys: [...deleteKeys].sort(), brandSkipped: [...brandSkipped].sort() };
}

async function main() {
  const [stories, ingest, media] = await Promise.all([
    prisma.story.count(),
    prisma.ingestItem.count(),
    prisma.mediaAsset.count(),
  ]);
  const { deleteKeys, brandSkipped } = await collectKeys();

  console.log(`[counts] stories=${stories} ingestItems=${ingest} mediaAssets=${media}`);
  console.log(`[cdn] keys to delete=${deleteKeys.length} brand skipped=${brandSkipped.length}`);
  if (brandSkipped.length) {
    for (const k of brandSkipped.slice(0, 10)) console.log(`  keep: ${k}`);
    if (brandSkipped.length > 10) console.log(`  … +${brandSkipped.length - 10} more brand keys`);
  }
  if (deleteKeys.length && deleteKeys.length <= 20) {
    for (const k of deleteKeys) console.log(`  delete: ${k}`);
  } else if (deleteKeys.length) {
    for (const k of deleteKeys.slice(0, 8)) console.log(`  delete: ${k}`);
    console.log(`  … +${deleteKeys.length - 8} more`);
  }

  if (!apply) {
    console.log("Dry-run only. Re-run with --apply to delete articles, ingest, and non-brand CDN/local media.");
    return;
  }

  console.log(`[cdn] deleting ${deleteKeys.length} objects (brand/ preserved)…`);
  let deleted = 0;
  for (const key of deleteKeys) {
    await deleteObject(key);
    deleted += 1;
    if (deleted % 50 === 0) console.log(`  … ${deleted}/${deleteKeys.length}`);
  }
  console.log(`[cdn] delete attempted for ${deleted} keys`);

  // Break Story ↔ IngestItem link, then delete children that may not cascade.
  await prisma.story.updateMany({ data: { ingestItemId: null } });
  await prisma.mediaAsset.deleteMany({});
  await prisma.story.deleteMany({});
  await prisma.ingestItem.deleteMany({});
  await prisma.sourceFeed.updateMany({ data: { lastFetchedAt: null, lastError: null } });

  const after = await Promise.all([prisma.story.count(), prisma.ingestItem.count(), prisma.mediaAsset.count()]);
  console.log(`[done] stories=${after[0]} ingestItems=${after[1]} mediaAssets=${after[2]}`);
  console.log("Brand media under brand/ was not deleted. Re-ingest with: npm run jobs:ingest-feeds && npm run jobs:process-auto-content");
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
