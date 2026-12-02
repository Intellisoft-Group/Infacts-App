/**
 * Idempotent: upsert all TV9 Network news-sitemaps (language brands + News9 English).
 *
 *   cd apps/web && npm run db:seed-tv9
 *   cd apps/web && npm run db:seed-tv9 -- --lang=hi
 *   cd apps/web && npm run db:seed-tv9 -- --skip-verify
 *   cd apps/web && npm run db:seed-tv9 -- --verify-only
 *
 * Then: npm run jobs:ingest-feeds && npm run jobs:process-auto-content
 * Requires SARVAM_API_KEY for card summarization.
 */
import { PrismaClient, Reach } from "@prisma/client";
import { detectFeedKind, fetchFeedItems } from "../src/lib/ingest/rss";

const prisma = new PrismaClient();

type Tv9Feed = {
  language: string;
  publisherName: string;
  siteUrl: string;
  feedUrl: string;
  feedName: string;
};

/** TV9 Network only — News9 is TV9's English brand. */
const TV9_NETWORK: Tv9Feed[] = [
  {
    language: "te",
    publisherName: "TV9 Telugu",
    siteUrl: "https://tv9telugu.com",
    feedUrl: "https://tv9telugu.com/news-sitemap.xml",
    feedName: "TV9 Telugu — News sitemap",
  },
  {
    language: "hi",
    publisherName: "TV9 Hindi",
    siteUrl: "https://www.tv9hindi.com",
    feedUrl: "https://www.tv9hindi.com/news-sitemap.xml",
    feedName: "TV9 Hindi — News sitemap",
  },
  {
    language: "ta",
    publisherName: "TV9 Tamil",
    siteUrl: "https://www.tv9tamilnews.com",
    feedUrl: "https://www.tv9tamilnews.com/news-sitemap.xml",
    feedName: "TV9 Tamil — News sitemap",
  },
  {
    language: "en",
    publisherName: "TV9 News9 (English)",
    siteUrl: "https://www.news9live.com",
    feedUrl: "https://www.news9live.com/news-sitemap.xml",
    feedName: "TV9 News9 — News sitemap",
  },
  {
    language: "kn",
    publisherName: "TV9 Kannada",
    siteUrl: "https://tv9kannada.com",
    feedUrl: "https://tv9kannada.com/news-sitemap.xml",
    feedName: "TV9 Kannada — News sitemap",
  },
];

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
      nameTa: "உள்ளூர்",
      nameKn: "ಸ್ಥಳೀಯ",
      sortOrder: 10,
    },
  });
  return created.id;
}

async function upsertOne(cfg: Tv9Feed, categoryId: string) {
  let publisher = await prisma.sourcePublisher.findFirst({
    where: { name: cfg.publisherName },
  });
  if (publisher) {
    publisher = await prisma.sourcePublisher.update({
      where: { id: publisher.id },
      data: { siteUrl: cfg.siteUrl, active: true },
    });
  } else {
    publisher = await prisma.sourcePublisher.create({
      data: { name: cfg.publisherName, siteUrl: cfg.siteUrl, active: true },
    });
  }
  console.log(`[publisher] ${publisher.name} (${publisher.id})`);

  const data = {
    name: cfg.feedName,
    siteUrl: cfg.siteUrl,
    language: cfg.language,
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
    where: { feedUrl: cfg.feedUrl },
    update: data,
    create: { feedUrl: cfg.feedUrl, ...data },
  });
  console.log(`[feed] ${row.name}  lang=${cfg.language}  ${cfg.feedUrl}`);
  return row;
}

async function verifyOne(cfg: Tv9Feed) {
  console.log(`\n--- Verify ${cfg.publisherName} ---`);
  const items = await fetchFeedItems(cfg.feedUrl);
  if (items.length === 0) {
    throw new Error(`${cfg.publisherName} news-sitemap parsed 0 items`);
  }
  const sample = items[0];
  console.log(
    `[verify OK] items=${items.length}  title="${(sample?.title || "").slice(0, 60)}"  url=${sample?.url}`
  );
  if (!sample?.publishedAt) {
    console.warn("[verify] warning: sample missing publication date");
  }
}

async function sniff(cfg: Tv9Feed) {
  try {
    const res = await fetch(cfg.feedUrl, {
      headers: { "user-agent": "Mozilla/5.0 (compatible; InfactsBot/1.0)" },
      cache: "no-store",
    });
    const body = await res.text();
    console.log(`[sniff] ${cfg.language} kind=${detectFeedKind(body)} status=${res.status}`);
  } catch (e) {
    console.warn(`[sniff] ${cfg.language} failed`, e);
  }
}

async function main() {
  const skipVerify = process.argv.includes("--skip-verify");
  const verifyOnly = process.argv.includes("--verify-only");
  const langArg = process.argv.find((a) => a.startsWith("--lang="));
  const onlyLang = langArg ? langArg.split("=")[1]?.toLowerCase() : null;

  const feeds = onlyLang ? TV9_NETWORK.filter((f) => f.language === onlyLang) : TV9_NETWORK;
  if (!feeds.length) {
    throw new Error(`No TV9 feeds for --lang=${onlyLang}. Use te|hi|ta|en|kn`);
  }

  if (!verifyOnly) {
    const categoryId = await ensureLocalCategory();
    for (const cfg of feeds) {
      await upsertOne(cfg, categoryId);
    }
  }

  if (!skipVerify) {
    for (const cfg of feeds) {
      await verifyOne(cfg);
    }
  } else {
    for (const cfg of feeds) {
      await sniff(cfg);
    }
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
