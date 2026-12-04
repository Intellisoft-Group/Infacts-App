/**
 * Idempotent: upsert NTV Telugu section RSS feeds (auto-publish, card-only — no Read full story).
 *
 *   cd apps/web && npm run db:seed-ntv
 *   cd apps/web && npm run db:seed-ntv -- --skip-verify
 *   cd apps/web && npm run db:seed-ntv -- --verify-only
 *
 * Then ingest:
 *   npm run jobs:ingest-feeds && npm run jobs:process-auto-content
 *
 * VPS: same commands after pull; requires SARVAM_API_KEY for card summarization.
 */
import { PrismaClient, Reach } from "@prisma/client";
import { fetchFeedItems } from "../src/lib/ingest/rss";
import { normalizePlaceKey } from "../src/lib/locations";

const prisma = new PrismaClient();

const PUBLISHER_NAME = "NTV";
const PUBLISHER_SITE = "https://ntvtelugu.com";

/** Legacy whole-site feed — deactivate so section feeds own coverage. */
const LEGACY_FEED_URLS = [
  "https://ntvtelugu.com/feed",
  "https://ntvtelugu.com/feed/",
];

type FeedDef = {
  name: string;
  feedUrl: string;
  categorySlug: string;
  reach: Reach;
  /** Prefer STATE Location names when reach is STATE. */
  placeAliases?: string[];
};

const FEEDS: FeedDef[] = [
  {
    name: "Andhra Pradesh",
    feedUrl: "https://ntvtelugu.com/andhra-pradesh-news/feed",
    categorySlug: "local",
    reach: Reach.STATE,
    placeAliases: ["Andhra Pradesh"],
  },
  {
    name: "Telangana",
    feedUrl: "https://ntvtelugu.com/telangana-news/feed",
    categorySlug: "local",
    reach: Reach.STATE,
    placeAliases: ["Telangana"],
  },
  {
    name: "National",
    feedUrl: "https://ntvtelugu.com/national-news/feed",
    categorySlug: "politics",
    reach: Reach.NATIONAL,
  },
  {
    name: "International",
    feedUrl: "https://ntvtelugu.com/international-news/feed",
    categorySlug: "politics",
    reach: Reach.NATIONAL,
  },
  {
    name: "Movies",
    feedUrl: "https://ntvtelugu.com/movie-news/feed",
    categorySlug: "entertainment",
    reach: Reach.NATIONAL,
  },
  {
    name: "Sports",
    feedUrl: "https://ntvtelugu.com/sports/feed",
    categorySlug: "sports",
    reach: Reach.NATIONAL,
  },
  {
    name: "Business",
    feedUrl: "https://ntvtelugu.com/business-news/feed",
    categorySlug: "business",
    reach: Reach.NATIONAL,
  },
  {
    name: "Technology",
    feedUrl: "https://ntvtelugu.com/technology/feed",
    categorySlug: "science",
    reach: Reach.NATIONAL,
  },
  {
    name: "Lifestyle",
    feedUrl: "https://ntvtelugu.com/lifestyle/feed",
    categorySlug: "lifestyle",
    reach: Reach.NATIONAL,
  },
];

const EXTRA_CATEGORIES: Array<{
  slug: string;
  nameEn: string;
  nameTe: string;
  nameHi: string;
}> = [
  { slug: "local", nameEn: "Local", nameTe: "స్థానికం", nameHi: "स्थानीय" },
  { slug: "entertainment", nameEn: "Entertainment", nameTe: "వినోదం", nameHi: "मनोरंजन" },
  { slug: "science", nameEn: "Science", nameTe: "సైన్స్", nameHi: "विज्ञान" },
  { slug: "lifestyle", nameEn: "Lifestyle", nameTe: "లైఫ్‌స్టైల్", nameHi: "लाइफस्टाइल" },
];

async function ensureCategories() {
  for (const c of EXTRA_CATEGORIES) {
    await prisma.category.upsert({
      where: { slug: c.slug },
      update: { nameEn: c.nameEn, nameTe: c.nameTe, nameHi: c.nameHi },
      create: { ...c, sortOrder: 100 },
    });
  }
}

async function findStateLocation(aliases: string[]) {
  const locs = await prisma.location.findMany({
    where: {
      level: "STATE",
      OR: aliases.flatMap((a) => [
        { name: { equals: a, mode: "insensitive" as const } },
        { name: { contains: a, mode: "insensitive" as const } },
      ]),
    },
    select: { id: true, name: true, level: true },
    take: 20,
  });
  if (!locs.length) return null;
  const keys = aliases.map((a) => normalizePlaceKey(a)).filter(Boolean);
  return locs.find((l) => keys.includes(normalizePlaceKey(l.name))) ?? locs[0] ?? null;
}

async function upsertPublisherAndFeeds() {
  await ensureCategories();

  const neededSlugs = [...new Set(FEEDS.map((f) => f.categorySlug))];
  const cats = await prisma.category.findMany({
    where: { slug: { in: neededSlugs } },
    select: { id: true, slug: true },
  });
  const catBySlug = new Map(cats.map((c) => [c.slug, c.id]));
  for (const slug of neededSlugs) {
    if (!catBySlug.has(slug)) {
      throw new Error(`Missing category slug "${slug}" — run prisma seed first`);
    }
  }

  let publisher = await prisma.sourcePublisher.findFirst({
    where: { name: PUBLISHER_NAME },
  });
  if (publisher) {
    publisher = await prisma.sourcePublisher.update({
      where: { id: publisher.id },
      data: { siteUrl: PUBLISHER_SITE, active: true },
    });
  } else {
    publisher = await prisma.sourcePublisher.create({
      data: { name: PUBLISHER_NAME, siteUrl: PUBLISHER_SITE, active: true },
    });
  }
  console.log(`[publisher] ${publisher.name} (${publisher.id})`);

  const legacyOff = await prisma.sourceFeed.updateMany({
    where: { feedUrl: { in: LEGACY_FEED_URLS } },
    data: { active: false },
  });
  if (legacyOff.count) {
    console.log(`[legacy] deactivated ${legacyOff.count} whole-site NTV feed(s)`);
  }

  for (const f of FEEDS) {
    let locationId: string | null = null;
    let reach = f.reach;
    if (f.placeAliases?.length) {
      const loc = await findStateLocation(f.placeAliases);
      if (loc) {
        locationId = loc.id;
        reach = Reach.STATE;
        console.log(`[place] ${f.name} → ${loc.name} (${loc.level})`);
      } else {
        console.log(`[place miss] ${f.name} — no STATE for ${f.placeAliases.join(" / ")} (import places later)`);
        reach = Reach.NATIONAL;
      }
    }

    const data = {
      name: f.name,
      siteUrl: PUBLISHER_SITE,
      language: "te",
      publisherId: publisher.id,
      categoryId: catBySlug.get(f.categorySlug)!,
      reach,
      locationId,
      active: true,
      trusted: true,
      autoPublish: true,
      // Card-only in Reader — never attach outbound "Read full story".
      attachSourceUrl: false,
      searchImageFallback: true,
      pollMinutes: 15,
    };

    const row = await prisma.sourceFeed.upsert({
      where: { feedUrl: f.feedUrl },
      update: data,
      create: { feedUrl: f.feedUrl, ...data },
    });
    console.log(
      `[feed] ${row.name.padEnd(14)} autoPublish=${row.autoPublish} attachSourceUrl=${row.attachSourceUrl}  ${f.feedUrl}`,
    );
  }

  // Strip accidental Read-full links if any NTV feed was toggled on earlier.
  const cleared = await prisma.sourceFeed.updateMany({
    where: { publisherId: publisher.id, attachSourceUrl: true },
    data: { attachSourceUrl: false },
  });
  if (cleared.count) {
    console.log(`[ok] cleared attachSourceUrl on ${cleared.count} NTV feed(s)`);
  }
}

async function verifyFeeds() {
  console.log("\n--- RSS verify ---");
  const results: Array<{ name: string; items: number; error?: string }> = [];
  for (const f of FEEDS) {
    try {
      const items = await fetchFeedItems(f.feedUrl);
      if (items.length === 0) {
        results.push({ name: f.name, items: 0, error: "parsed 0 items" });
        console.error(`[verify FAIL] ${f.name}: 0 items`);
      } else {
        results.push({ name: f.name, items: items.length });
        console.log(
          `[verify OK] ${f.name.padEnd(14)} items=${items.length}  sample="${items[0]?.title?.slice(0, 50)}"`,
        );
      }
    } catch (e) {
      const msg = (e as Error).message;
      results.push({ name: f.name, items: 0, error: msg });
      console.error(`[verify FAIL] ${f.name}: ${msg}`);
    }
  }
  const failed = results.filter((r) => r.error || r.items === 0);
  if (failed.length) {
    throw new Error(`${failed.length}/${results.length} feeds failed verification`);
  }
}

async function main() {
  const skipVerify = process.argv.includes("--skip-verify");
  const verifyOnly = process.argv.includes("--verify-only");

  if (!verifyOnly) {
    await upsertPublisherAndFeeds();
  }
  if (!skipVerify) {
    await verifyFeeds();
  }
  console.log("\nDone. Next: npm run jobs:ingest-feeds && npm run jobs:process-auto-content");
}

main()
  .then(() => prisma.$disconnect())
  .then(() => process.exit(0))
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
