/**
 * Idempotent: upsert Repute Today English section RSS feeds
 * (auto-publish + Read full story on every Repute Today feed only).
 *
 *   cd apps/web && npm run db:seed-reputetoday
 *   cd apps/web && npm run db:seed-reputetoday -- --skip-verify
 *   cd apps/web && npm run db:seed-reputetoday -- --verify-only
 *
 * Then ingest:
 *   npm run jobs:ingest-feeds && npm run jobs:process-auto-content
 */
import { PrismaClient, Reach } from "@prisma/client";
import { fetchFeedItems } from "../src/lib/ingest/rss";

const prisma = new PrismaClient();

const PUBLISHER_NAME = "Repute Today";
const PUBLISHER_SITE = "https://www.reputetoday.com";

/** Legacy whole-site feed — deactivate so section feeds own coverage. */
const LEGACY_FEED_URLS = [
  "https://www.reputetoday.com/feed/",
  "https://www.reputetoday.com/feed",
];

type FeedDef = {
  name: string;
  feedUrl: string;
  categorySlug: string;
};

const FEEDS: FeedDef[] = [
  {
    name: "Business",
    feedUrl: "https://www.reputetoday.com/category/business/feed",
    categorySlug: "business",
  },
  {
    name: "Entertainment",
    feedUrl: "https://www.reputetoday.com/category/entertainment/feed",
    categorySlug: "entertainment",
  },
  {
    name: "Lifestyle",
    feedUrl: "https://www.reputetoday.com/category/lifestyle/feed",
    categorySlug: "lifestyle",
  },
  {
    name: "World",
    feedUrl: "https://www.reputetoday.com/category/world/feed",
    categorySlug: "politics",
  },
  {
    name: "Politics",
    feedUrl: "https://www.reputetoday.com/category/politics/feed",
    categorySlug: "politics",
  },
  {
    name: "Sports",
    feedUrl: "https://www.reputetoday.com/category/sports/feed",
    categorySlug: "sports",
  },
  {
    name: "Technology",
    feedUrl: "https://www.reputetoday.com/category/technology/feed",
    categorySlug: "science",
  },
];

const EXTRA_CATEGORIES: Array<{
  slug: string;
  nameEn: string;
  nameTe: string;
  nameHi: string;
}> = [
  { slug: "business", nameEn: "Business", nameTe: "వ్యాపారం", nameHi: "व्यवसाय" },
  { slug: "entertainment", nameEn: "Entertainment", nameTe: "వినోదం", nameHi: "मनोरंजन" },
  { slug: "lifestyle", nameEn: "Lifestyle", nameTe: "లైఫ్‌స్టైల్", nameHi: "लाइफस्टाइल" },
  { slug: "politics", nameEn: "Politics", nameTe: "రాజకీయాలు", nameHi: "राजनीति" },
  { slug: "sports", nameEn: "Sports", nameTe: "క్రీడలు", nameHi: "खेल" },
  { slug: "science", nameEn: "Science", nameTe: "సైన్స్", nameHi: "विज्ञान" },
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
    console.log(`[legacy] deactivated ${legacyOff.count} whole-site Repute Today feed(s)`);
  }

  const feedIds: string[] = [];
  for (const f of FEEDS) {
    const data = {
      name: f.name,
      siteUrl: PUBLISHER_SITE,
      language: "en",
      publisherId: publisher.id,
      categoryId: catBySlug.get(f.categorySlug)!,
      reach: Reach.NATIONAL,
      locationId: null as string | null,
      active: true,
      trusted: true,
      autoPublish: true,
      attachSourceUrl: true,
      searchImageFallback: true,
      pollMinutes: 15,
    };

    const row = await prisma.sourceFeed.upsert({
      where: { feedUrl: f.feedUrl },
      update: data,
      create: { feedUrl: f.feedUrl, ...data },
    });
    feedIds.push(row.id);
    console.log(
      `[feed] ${row.name.padEnd(14)} en  autoPublish=true  attachSourceUrl=true  ${f.feedUrl}`,
    );
  }

  // Read full story is Repute Today only — clear the flag on every other publisher's feeds.
  const cleared = await prisma.sourceFeed.updateMany({
    where: {
      attachSourceUrl: true,
      publisherId: { not: publisher.id },
    },
    data: { attachSourceUrl: false },
  });
  if (cleared.count) {
    console.log(`[ok] cleared attachSourceUrl on ${cleared.count} non–Repute Today feed(s)`);
  }

  // Ensure every active Repute Today feed keeps the Read full story flag.
  await prisma.sourceFeed.updateMany({
    where: { publisherId: publisher.id, id: { in: feedIds } },
    data: { attachSourceUrl: true },
  });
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
