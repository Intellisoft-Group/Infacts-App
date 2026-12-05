/**
 * Completely remove astrology / jyotishyam from ALL publishers:
 * delete matching feeds, stories, ingest rows; deactivate astrology category.
 *
 *   cd apps/web && npm run db:purge-jyotishyam
 *   cd apps/web && npm run db:purge-jyotishyam -- --apply
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const apply = process.argv.includes("--apply");

const URL_HAS = [
  "jyotishyam",
  "/moral-stories",
  "/astrology",
  "/horoscope",
  "rashifal",
  "rasifal",
  "/vastu",
  "/panchang",
  "/kundli",
  "/numerology",
  "/tarot",
  "/raashi",
  "/rashi",
];

const FEED_NAME_HAS = [
  "Jyotishyam",
  "Astrology",
  "Horoscope",
  "Rashifal",
  "Vastu",
  "Panchang",
  "Kundli",
];

async function main() {
  const feeds = await prisma.sourceFeed.findMany({
    where: {
      OR: [
        ...FEED_NAME_HAS.map((s) => ({
          name: { contains: s, mode: "insensitive" as const },
        })),
        ...URL_HAS.map((s) => ({
          feedUrl: { contains: s.replace(/^\//, ""), mode: "insensitive" as const },
        })),
        { category: { slug: "astrology" } },
      ],
    },
    select: { id: true, name: true, feedUrl: true, active: true },
  });
  const feedIds = feeds.map((f) => f.id);

  const stories = await prisma.story.findMany({
    where: {
      OR: [
        ...(feedIds.length ? [{ sourceFeedId: { in: feedIds } }] : []),
        { category: { slug: "astrology" } },
        ...URL_HAS.map((s) => ({
          sourceUrl: { contains: s.replace(/^\//, ""), mode: "insensitive" as const },
        })),
      ],
    },
    select: { id: true, sourceUrl: true, status: true },
  });
  const storyIds = [...new Set(stories.map((s) => s.id))];

  const ingest = await prisma.ingestItem.findMany({
    where: {
      OR: [
        ...(feedIds.length ? [{ sourceFeedId: { in: feedIds } }] : []),
        { category: { slug: "astrology" } },
        ...URL_HAS.flatMap((s) => {
          const needle = s.replace(/^\//, "");
          return [
            { canonicalUrl: { contains: needle, mode: "insensitive" as const } },
            { sourceUrl: { contains: needle, mode: "insensitive" as const } },
          ];
        }),
      ],
    },
    select: { id: true },
  });

  console.log(
    `[astrology] feeds=${feeds.length} stories=${storyIds.length} ingest=${ingest.length}`,
  );
  for (const f of feeds) {
    console.log(`  feed: ${f.active ? "ON " : "off"} ${f.name}  ${f.feedUrl}`);
  }
  for (const s of stories.slice(0, 20)) {
    console.log(`  story: ${s.status}  ${s.sourceUrl ?? s.id}`);
  }
  if (stories.length > 20) console.log(`  … +${stories.length - 20} more stories`);

  if (!apply) {
    console.log("\nDry-run. Re-run with --apply to delete feeds, stories, and ingest rows.");
    return;
  }

  if (storyIds.length) {
    await prisma.story.updateMany({
      where: { id: { in: storyIds } },
      data: { ingestItemId: null, sourceFeedId: null },
    });
    await prisma.mediaAsset.deleteMany({ where: { storyId: { in: storyIds } } });
    await prisma.storyEdition.deleteMany({ where: { storyId: { in: storyIds } } });
    await prisma.story.deleteMany({ where: { id: { in: storyIds } } });
    console.log(`[astrology] deleted stories=${storyIds.length}`);
  }

  if (ingest.length) {
    await prisma.ingestItem.deleteMany({
      where: { id: { in: ingest.map((i) => i.id) } },
    });
    console.log(`[astrology] deleted ingest=${ingest.length}`);
  }

  if (feedIds.length) {
    await prisma.ingestItem.deleteMany({ where: { sourceFeedId: { in: feedIds } } });
    await prisma.story.updateMany({
      where: { sourceFeedId: { in: feedIds } },
      data: { sourceFeedId: null },
    });
    await prisma.sourceFeed.deleteMany({ where: { id: { in: feedIds } } });
    console.log(`[astrology] deleted feeds=${feedIds.length}`);
  }

  // Any leftover feed still tagged astrology → force off + unlink category
  const left = await prisma.sourceFeed.updateMany({
    where: { category: { slug: "astrology" } },
    data: { active: false, categoryId: null, autoPublish: false },
  });
  if (left.count) console.log(`[astrology] deactivated leftover feeds=${left.count}`);

  await prisma.category.updateMany({
    where: { slug: "astrology" },
    data: { active: false },
  });
  console.log("[astrology] category active=false");
  console.log("[astrology] done — all publishers; URL + feed blocks stay in pipeline");
}

main()
  .then(() => prisma.$disconnect())
  .then(() => process.exit(0))
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
