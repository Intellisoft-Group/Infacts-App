/**
 * Idempotent: upsert 16 language=ta section feeds under publisher "OneIndia".
 * Skips tamil-jokes-fb.xml (empty feed).
 *
 *   cd apps/web && npx tsx scripts/seed-oneindia-tamil-feeds.ts
 *
 * Flags:
 *   --skip-verify   upsert only (no RSS fetch)
 *   --verify-only   fetch/parse only (no DB writes)
 */
import { PrismaClient, Reach } from "@prisma/client";
import { fetchFeedItems } from "../src/lib/ingest/rss";

const prisma = new PrismaClient();

const PUBLISHER_NAME = "OneIndia";
const PUBLISHER_SITE = "https://www.oneindia.com";
const SITE = "https://tamil.oneindia.com";
const BASE = `${SITE}/rss/feeds`;
const LEGACY_NAMES = ["OneIndia Telugu", "OneIndia English", "OneIndia Hindi", "OneIndia Tamil"];

const CATEGORIES: Array<{
  slug: string;
  nameEn: string;
  nameTe: string;
  nameHi: string;
  nameTa: string;
}> = [
  { slug: "entertainment", nameEn: "Entertainment", nameTe: "వినోదం", nameHi: "मनोरंजन", nameTa: "பொழுதுபோக்கு" },
  { slug: "science", nameEn: "Science", nameTe: "సైన్స్", nameHi: "विज्ञान", nameTa: "அறிவியல்" },
  { slug: "astrology", nameEn: "Astrology", nameTe: "జ్యోతిష్యం", nameHi: "ज्योतिष", nameTa: "ஜோதிடம்" },
  { slug: "religion", nameEn: "Religion", nameTe: "మతం", nameHi: "धर्म", nameTa: "மதம்" },
];

const FEEDS: Array<{
  name: string;
  path: string;
  categorySlug: string;
  reach?: Reach;
  /** Exclusives / columnists left out of automation */
  active?: boolean;
}> = [
  { name: "Main", path: "oneindia-tamil-fb.xml", categorySlug: "politics" },
  { name: "News", path: "tamil-news-fb.xml", categorySlug: "politics" },
  { name: "Astrology", path: "tamil-astrology-fb.xml", categorySlug: "astrology", active: false },
  { name: "Columnists", path: "tamil-columnists-fb.xml", categorySlug: "politics", active: false },
  { name: "Memes", path: "tamil-memes-fb.xml", categorySlug: "entertainment" },
  { name: "Partner content", path: "tamil-partner-content-fb.xml", categorySlug: "business", active: false },
  { name: "Spirituality", path: "tamil-spirtuality-fb.xml", categorySlug: "religion", active: false },
  { name: "Health", path: "tamil-health-fb.xml", categorySlug: "health" },
  { name: "Technology", path: "tamil-technology-fb.xml", categorySlug: "science" },
  { name: "Automobiles", path: "tamil-automobiles-fb.xml", categorySlug: "business" },
  { name: "Weather", path: "tamil-weather-fb.xml", categorySlug: "local", reach: Reach.STATE },
  { name: "Gold rate", path: "oneindia-gold-rate-fb.xml", categorySlug: "business" },
  { name: "Artificial Intelligence", path: "artificial-intelligence-fb.xml", categorySlug: "science" },
  { name: "Cinema", path: "tamil-cinema-fb.xml", categorySlug: "entertainment" },
  { name: "OTT", path: "tamil-ott-fb.xml", categorySlug: "entertainment" },
  { name: "Education", path: "tamil-education-fb.xml", categorySlug: "education" },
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

async function ensureOneIndiaPublisher() {
  let publisher = await prisma.sourcePublisher.findFirst({ where: { name: PUBLISHER_NAME } });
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

  const legacy = await prisma.sourcePublisher.findMany({
    where: { name: { in: LEGACY_NAMES } },
    select: { id: true, name: true },
  });
  for (const old of legacy) {
    const moved = await prisma.sourceFeed.updateMany({
      where: { publisherId: old.id },
      data: { publisherId: publisher.id },
    });
    await prisma.sourcePublisher.delete({ where: { id: old.id } });
    console.log(`[migrate] ${old.name} → ${PUBLISHER_NAME} (feeds=${moved.count})`);
  }

  return publisher;
}

async function upsertPublisherAndFeeds() {
  await ensureCategories();
  const publisher = await ensureOneIndiaPublisher();
  console.log(`[publisher] ${publisher.name} (${publisher.id})`);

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

  for (const f of FEEDS) {
    const feedUrl = `${BASE}/${f.path}`;
    const data = {
      name: f.name,
      siteUrl: SITE,
      language: "ta",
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
  const results: Array<{ name: string; url: string; items: number; images: number; error?: string }> = [];
  for (const f of FEEDS) {
    const url = `${BASE}/${f.path}`;
    try {
      const items = await fetchFeedItems(url);
      const images = items.filter((i) => i.imageUrl).length;
      if (items.length === 0) {
        results.push({ name: f.name, url, items: 0, images: 0, error: "parsed 0 items" });
        console.error(`[verify FAIL] ${f.name}: 0 items`);
      } else {
        results.push({ name: f.name, url, items: items.length, images });
        console.log(
          `[verify OK] ${f.name.padEnd(24)} items=${items.length} images=${images}  sample="${items[0]?.title?.slice(0, 40)}"`
        );
      }
    } catch (e) {
      const msg = (e as Error).message;
      results.push({ name: f.name, url, items: 0, images: 0, error: msg });
      console.error(`[verify FAIL] ${f.name}: ${msg}`);
    }
  }
  const failed = results.filter((r) => r.error || r.items === 0);
  if (failed.length) {
    throw new Error(`${failed.length}/${results.length} feeds failed verification`);
  }
  return results;
}

async function reportTree() {
  const pub = await prisma.sourcePublisher.findFirst({
    where: { name: PUBLISHER_NAME },
    include: { feeds: { select: { language: true } } },
  });
  if (!pub) return;
  const byLang = new Map<string, number>();
  for (const f of pub.feeds) {
    byLang.set(f.language, (byLang.get(f.language) ?? 0) + 1);
  }
  console.log("\n--- OneIndia tree ---");
  for (const [lang, n] of [...byLang.entries()].sort()) {
    console.log(`  ${lang}: ${n} feeds`);
  }
  console.log(`  total: ${pub.feeds.length}`);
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
  await reportTree();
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
