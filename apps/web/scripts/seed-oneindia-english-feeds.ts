/**
 * Idempotent: upsert 18 language=en section feeds under publisher "OneIndia".
 *
 *   cd apps/web && npx tsx scripts/seed-oneindia-english-feeds.ts
 *
 * Flags:
 *   --skip-verify   upsert only (no RSS fetch)
 *   --verify-only   fetch/parse only (no DB writes)
 */
import { PrismaClient, Reach } from "@prisma/client";
import { fetchFeedItems } from "../src/lib/ingest/rss";

const prisma = new PrismaClient();

const PUBLISHER_NAME = "OneIndia";
const SITE = "https://www.oneindia.com";
const BASE = `${SITE}/rss/feeds`;
const LEGACY_NAMES = ["OneIndia Telugu", "OneIndia English", "OneIndia Hindi"];

const CATEGORIES: Array<{
  slug: string;
  nameEn: string;
  nameTe: string;
  nameHi: string;
  nameTa: string;
}> = [
  { slug: "entertainment", nameEn: "Entertainment", nameTe: "వినోదం", nameHi: "मनोरंजन", nameTa: "பொழுதுபோக்கு" },
  { slug: "science", nameEn: "Science", nameTe: "సైన్స్", nameHi: "विज्ञान", nameTa: "அறிவியல்" },
];

const FEEDS: Array<{
  name: string;
  path: string;
  categorySlug: string;
  reach?: Reach;
  active?: boolean;
}> = [
  { name: "Main", path: "oneindia-fb.xml", categorySlug: "politics" },
  { name: "News India", path: "news-india-fb.xml", categorySlug: "politics" },
  { name: "Business", path: "news-business-fb.xml", categorySlug: "business" },
  { name: "Entertainment", path: "news-entertainment-fb.xml", categorySlug: "entertainment" },
  { name: "International", path: "news-international-fb.xml", categorySlug: "politics" },
  { name: "Sports", path: "news-sports-fb.xml", categorySlug: "sports" },
  { name: "Health", path: "news-health-fb.xml", categorySlug: "health" },
  { name: "Feature", path: "feature-fb.xml", categorySlug: "politics" },
  { name: "Chennai", path: "chennai-fb.xml", categorySlug: "local", reach: Reach.STATE },
  { name: "Cricket", path: "news-sports-cricket-fb.xml", categorySlug: "sports" },
  { name: "Partner content", path: "partner-content-fb.xml", categorySlug: "business", active: false },
  { name: "In the news", path: "in-the-news-fb.xml", categorySlug: "politics" },
  { name: "Artificial Intelligence", path: "artificial-intelligence-fb.xml", categorySlug: "science" },
  { name: "Information", path: "information-fb.xml", categorySlug: "science" },
  { name: "News updates", path: "news-updates-fb.xml", categorySlug: "politics" },
  { name: "Education & Jobs", path: "education-jobs-fb.xml", categorySlug: "jobs", active: false },
  { name: "In news", path: "in-news-fb.xml", categorySlug: "politics" },
  { name: "OTT", path: "tag-ott-fb.xml", categorySlug: "entertainment" },
];

async function ensureCategories() {
  for (const c of CATEGORIES) {
    await prisma.category.upsert({
      where: { slug: c.slug },
      update: {
        nameEn: c.nameEn,
        nameTe: c.nameTe,
        nameHi: c.nameHi,
        nameTa: c.nameTa,
      },
      create: {
        slug: c.slug,
        nameEn: c.nameEn,
        nameTe: c.nameTe,
        nameHi: c.nameHi,
        nameTa: c.nameTa,
        sortOrder: 100,
      },
    });
  }
}

async function upsertPublisherAndFeeds() {
  await ensureCategories();

  const cats = await prisma.category.findMany({
    where: { slug: { in: [...new Set(FEEDS.map((f) => f.categorySlug))] } },
    select: { id: true, slug: true },
  });
  const catBySlug = new Map(cats.map((c) => [c.slug, c.id]));
  for (const slug of new Set(FEEDS.map((f) => f.categorySlug))) {
    if (!catBySlug.has(slug)) {
      throw new Error(`Missing category slug "${slug}" — run prisma seed or ensureCategories first`);
    }
  }

  let publisher = await prisma.sourcePublisher.findFirst({
    where: { name: PUBLISHER_NAME },
  });
  if (publisher) {
    publisher = await prisma.sourcePublisher.update({
      where: { id: publisher.id },
      data: { siteUrl: SITE, active: true },
    });
  } else {
    publisher = await prisma.sourcePublisher.create({
      data: { name: PUBLISHER_NAME, siteUrl: SITE, active: true },
    });
  }
  const legacy = await prisma.sourcePublisher.findMany({
    where: { name: { in: LEGACY_NAMES } },
    select: { id: true, name: true },
  });
  for (const old of legacy) {
    await prisma.sourceFeed.updateMany({ where: { publisherId: old.id }, data: { publisherId: publisher.id } });
    await prisma.sourcePublisher.delete({ where: { id: old.id } });
    console.log(`[migrate] ${old.name} → ${PUBLISHER_NAME}`);
  }
  console.log(`[publisher] ${publisher.name} (${publisher.id})`);

  for (const f of FEEDS) {
    const feedUrl = `${BASE}/${f.path}`;
    const data = {
      name: f.name,
      siteUrl: SITE,
      language: "en",
      publisherId: publisher.id,
      categoryId: catBySlug.get(f.categorySlug)!,
      reach: f.reach ?? Reach.NATIONAL,
      active: f.active !== false,
      trusted: true,
      autoPublish: true,
      searchImageFallback: true,
      pollMinutes: 15,
    };
    const row = await prisma.sourceFeed.upsert({
      where: { feedUrl },
      update: data,
      create: { feedUrl, ...data },
    });
    console.log(`[feed] ${row.name.padEnd(24)} ${feedUrl}`);
  }
}

async function verifyFeeds() {
  const results: Array<{ name: string; url: string; items: number; error?: string }> = [];
  for (const f of FEEDS) {
    const url = `${BASE}/${f.path}`;
    try {
      const items = await fetchFeedItems(url);
      if (items.length === 0) {
        results.push({ name: f.name, url, items: 0, error: "parsed 0 items" });
        console.error(`[verify FAIL] ${f.name}: 0 items`);
      } else {
        results.push({ name: f.name, url, items: items.length });
        console.log(`[verify OK] ${f.name.padEnd(24)} items=${items.length}  sample="${items[0]?.title?.slice(0, 50)}"`);
      }
    } catch (e) {
      const msg = (e as Error).message;
      results.push({ name: f.name, url, items: 0, error: msg });
      console.error(`[verify FAIL] ${f.name}: ${msg}`);
    }
  }
  const failed = results.filter((r) => r.error || r.items === 0);
  if (failed.length) {
    throw new Error(`${failed.length}/${results.length} feeds failed verification`);
  }
  return results;
}

async function main() {
  const skipVerify = process.argv.includes("--skip-verify");
  const verifyOnly = process.argv.includes("--verify-only");

  if (!verifyOnly) {
    await upsertPublisherAndFeeds();
  }
  if (!skipVerify) {
    console.log("\n--- RSS verify ---");
    await verifyFeeds();
  }
  console.log("\nDone.");
}

main()
  .then(() => prisma.$disconnect())
  .then(() => process.exit(0))
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
