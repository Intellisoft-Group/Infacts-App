/**
 * Completely wipe astrology / jyotishyam from ALL publishers:
 * feeds, stories, ingest, then deactivate (and delete if unused) astrology category.
 *
 *   cd apps/web && npm run db:purge-jyotishyam
 *   cd apps/web && npm run db:purge-jyotishyam -- --apply
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const apply = process.argv.includes("--apply");

const URL_NEEDLES = [
  "jyotishyam",
  "moral-stories",
  "astrology",
  "horoscope",
  "rashifal",
  "rasifal",
  "vastu",
  "panchang",
  "kundli",
  "numerology",
  "tarot",
  "raashi",
  "rashi",
  "ज्योतिष",
  "राशिफल",
  "జ్యోతిష్యం",
  "రాశిఫలం",
];

const FEED_NAME_HAS = [
  "Jyotishyam",
  "Astrology",
  "Horoscope",
  "Rashifal",
  "Vastu",
  "Panchang",
  "Kundli",
  "Numerology",
  "Tarot",
];

const HEADLINE_HAS = [
  "jyotishyam",
  "horoscope",
  "rashifal",
  "astrology",
  "vastu",
  "moral stories",
  "moral-stories",
  "ज्योतिष",
  "राशिफल",
  "జ్యోతిష్యం",
  "రాశిఫలం",
  "జాతకం",
];

async function main() {
  const feeds = await prisma.sourceFeed.findMany({
    where: {
      OR: [
        ...FEED_NAME_HAS.map((s) => ({
          name: { contains: s, mode: "insensitive" as const },
        })),
        ...URL_NEEDLES.map((s) => ({
          feedUrl: { contains: s, mode: "insensitive" as const },
        })),
        { category: { slug: "astrology" } },
      ],
    },
    select: { id: true, name: true, feedUrl: true, active: true },
  });
  const feedIds = feeds.map((f) => f.id);

  const byUrlOrCat = await prisma.story.findMany({
    where: {
      OR: [
        ...(feedIds.length ? [{ sourceFeedId: { in: feedIds } }] : []),
        { category: { slug: "astrology" } },
        ...URL_NEEDLES.map((s) => ({
          sourceUrl: { contains: s, mode: "insensitive" as const },
        })),
      ],
    },
    select: { id: true, sourceUrl: true, status: true },
  });

  const byHeadline = await prisma.storyEdition.findMany({
    where: {
      OR: HEADLINE_HAS.map((s) => ({
        headline: { contains: s, mode: "insensitive" as const },
      })),
    },
    select: { storyId: true, headline: true },
  });

  const storyIdSet = new Set<string>([
    ...byUrlOrCat.map((s) => s.id),
    ...byHeadline.map((e) => e.storyId),
  ]);
  const storyIds = [...storyIdSet];

  const ingest = await prisma.ingestItem.findMany({
    where: {
      OR: [
        ...(feedIds.length ? [{ sourceFeedId: { in: feedIds } }] : []),
        { category: { slug: "astrology" } },
        ...URL_NEEDLES.flatMap((s) => [
          { canonicalUrl: { contains: s, mode: "insensitive" as const } },
          { sourceUrl: { contains: s, mode: "insensitive" as const } },
        ]),
      ],
    },
    select: { id: true },
  });

  console.log(
    `[astrology] feeds=${feeds.length} stories=${storyIds.length} ingest=${ingest.length} headlineHits=${byHeadline.length}`,
  );
  for (const f of feeds) {
    console.log(`  feed: ${f.active ? "ON " : "off"} ${f.name}  ${f.feedUrl}`);
  }
  for (const s of byUrlOrCat.slice(0, 15)) {
    console.log(`  story: ${s.status}  ${s.sourceUrl ?? s.id}`);
  }
  for (const e of byHeadline.slice(0, 10)) {
    console.log(`  headline: ${e.headline.slice(0, 80)}`);
  }
  if (storyIds.length > 20) console.log(`  … total stories=${storyIds.length}`);

  if (!apply) {
    console.log("\nDry-run. Re-run with --apply to DELETE feeds, stories, and ingest.");
    return;
  }

  if (storyIds.length) {
    await prisma.story.updateMany({
      where: { id: { in: storyIds } },
      data: { ingestItemId: null, sourceFeedId: null, categoryId: null },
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

  // Unlink then delete every astrology-tagged / named feed
  const allAstroFeedIds = [
    ...new Set([
      ...feedIds,
      ...(
        await prisma.sourceFeed.findMany({
          where: { category: { slug: "astrology" } },
          select: { id: true },
        })
      ).map((f) => f.id),
    ]),
  ];

  if (allAstroFeedIds.length) {
    await prisma.ingestItem.deleteMany({
      where: { sourceFeedId: { in: allAstroFeedIds } },
    });
    await prisma.story.updateMany({
      where: { sourceFeedId: { in: allAstroFeedIds } },
      data: { sourceFeedId: null },
    });
    await prisma.sourceFeed.deleteMany({ where: { id: { in: allAstroFeedIds } } });
    console.log(`[astrology] deleted feeds=${allAstroFeedIds.length}`);
  }

  // Clear category from anything still pointing at it
  const cat = await prisma.category.findFirst({
    where: { slug: "astrology" },
    select: { id: true },
  });
  if (cat) {
    await prisma.story.updateMany({
      where: { categoryId: cat.id },
      data: { categoryId: null },
    });
    await prisma.sourceFeed.updateMany({
      where: { categoryId: cat.id },
      data: { categoryId: null, active: false, autoPublish: false },
    });
    await prisma.ingestItem.updateMany({
      where: { categoryId: cat.id },
      data: { categoryId: null },
    });
    await prisma.category.update({
      where: { id: cat.id },
      data: { active: false },
    });
    // Delete category row if nothing still references it
    try {
      await prisma.category.delete({ where: { id: cat.id } });
      console.log("[astrology] category row deleted");
    } catch {
      console.log("[astrology] category kept inactive (still referenced)");
    }
  }

  console.log("[astrology] CLEAR complete — pipeline still blocks these URLs/feeds forever");
}

main()
  .then(() => prisma.$disconnect())
  .then(() => process.exit(0))
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
