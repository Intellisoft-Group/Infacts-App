/**
 * Idempotent: upsert Repute Today English RSS (auto-publish + Read full story link).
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
const FEED_URL = "https://www.reputetoday.com/feed/";
const FEED_NAME = "Repute Today — English";

async function ensureNewsCategory() {
  const preferred = ["news", "national", "politics", "local"];
  for (const slug of preferred) {
    const row = await prisma.category.findUnique({ where: { slug } });
    if (row) return row.id;
  }
  const any = await prisma.category.findFirst({
    where: { active: true },
    orderBy: { sortOrder: "asc" },
    select: { id: true },
  });
  if (any) return any.id;
  const created = await prisma.category.create({
    data: {
      slug: "news",
      nameEn: "News",
      nameTe: "వార్తలు",
      nameHi: "समाचार",
      sortOrder: 1,
    },
  });
  return created.id;
}

async function upsertPublisherAndFeed() {
  const categoryId = await ensureNewsCategory();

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
    language: "en",
    publisherId: publisher.id,
    categoryId,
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
    where: { feedUrl: FEED_URL },
    update: data,
    create: { feedUrl: FEED_URL, ...data },
  });
  console.log(`[feed] ${row.name}  ${FEED_URL}  autoPublish=true  attachSourceUrl=true`);

  // Read full story is Repute Today only — clear the flag on every other feed.
  const cleared = await prisma.sourceFeed.updateMany({
    where: { id: { not: row.id }, attachSourceUrl: true },
    data: { attachSourceUrl: false },
  });
  if (cleared.count) {
    console.log(`[ok] cleared attachSourceUrl on ${cleared.count} other feed(s)`);
  }
  return row;
}

async function verifyFeed() {
  console.log("\n--- RSS verify ---");
  const items = await fetchFeedItems(FEED_URL);
  if (items.length === 0) {
    throw new Error("Repute Today feed parsed 0 items");
  }
  console.log(
    `[verify OK] items=${items.length}  sample="${items[0]?.title?.slice(0, 60)}"  url=${items[0]?.url}`,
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
