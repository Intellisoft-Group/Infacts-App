/**
 * Idempotent: upsert AP7AM Telugu RSS.
 *
 *   cd apps/web && npm run db:seed-ap7am
 *   cd apps/web && npm run db:seed-ap7am -- --skip-verify
 *   cd apps/web && npm run db:seed-ap7am -- --verify-only
 *
 * Then ingest:
 *   npm run jobs:ingest-feeds && npm run jobs:process-auto-content
 */
import { PrismaClient, Reach } from "@prisma/client";
import { fetchFeedItems } from "../src/lib/ingest/rss";

const prisma = new PrismaClient();

const PUBLISHER_NAME = "AP7AM";
const PUBLISHER_SITE = "https://www.ap7am.com";
const FEED_URL = "https://www.ap7am.com/rss/telugu-news.xml";
const FEED_NAME = "AP7AM — Telugu";

async function ensureLocalCategory() {
  const existing = await prisma.category.findUnique({ where: { slug: "local" } });
  if (existing) return existing.id;
  const politics = await prisma.category.findUnique({ where: { slug: "politics" } });
  if (politics) return politics.id;
  const created = await prisma.category.create({
    data: {
      slug: "local",
      nameEn: "Local",
      nameTe: "స్థానికం",
      nameHi: "स्थानीय",
      sortOrder: 10,
    },
  });
  return created.id;
}

async function upsertPublisherAndFeed() {
  const categoryId = await ensureLocalCategory();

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

  const data = {
    name: FEED_NAME,
    siteUrl: PUBLISHER_SITE,
    language: "te",
    publisherId: publisher.id,
    categoryId,
    reach: Reach.NATIONAL,
    locationId: null as string | null,
    active: true,
    trusted: true,
    autoPublish: true,
    searchImageFallback: true,
    pollMinutes: 15,
  };

  const row = await prisma.sourceFeed.upsert({
    where: { feedUrl: FEED_URL },
    update: data,
    create: { feedUrl: FEED_URL, ...data },
  });
  console.log(`[feed] ${row.name}  ${FEED_URL}`);
  return row;
}

async function verifyFeed() {
  console.log("\n--- RSS verify ---");
  const items = await fetchFeedItems(FEED_URL);
  if (items.length === 0) {
    throw new Error("AP7AM feed parsed 0 items");
  }
  console.log(
    `[verify OK] items=${items.length}  sample="${items[0]?.title?.slice(0, 60)}"`,
  );
}

async function main() {
  const skipVerify = process.argv.includes("--skip-verify");
  const verifyOnly = process.argv.includes("--verify-only");

  if (!verifyOnly) {
    await upsertPublisherAndFeed();
  }
  if (!skipVerify) {
    await verifyFeed();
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
