/**
 * Hard-purge astrology / jyotishyam / moral-stories from DB and delete those feeds.
 *
 *   cd apps/web && npx tsx scripts/purge-jyotishyam.ts
 *   cd apps/web && npx tsx scripts/purge-jyotishyam.ts --apply
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const apply = process.argv.includes("--apply");

const URL_HAS = ["jyotishyam", "/moral-stories", "/astrology", "/horoscope", "rashifal", "rasifal"];

async function main() {
  const feeds = await prisma.sourceFeed.findMany({
    where: {
      OR: [
        { name: { contains: "Jyotishyam", mode: "insensitive" } },
        { name: { contains: "Astrology", mode: "insensitive" } },
        { feedUrl: { contains: "jyotishyam", mode: "insensitive" } },
        { feedUrl: { contains: "astrology", mode: "insensitive" } },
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
        ...URL_HAS.map((s) => ({ sourceUrl: { contains: s, mode: "insensitive" as const } })),
      ],
    },
    select: { id: true, sourceUrl: true, status: true },
  });
  const storyIds = stories.map((s) => s.id);

  const ingest = await prisma.ingestItem.findMany({
    where: {
      OR: [
        ...(feedIds.length ? [{ sourceFeedId: { in: feedIds } }] : []),
        ...URL_HAS.flatMap((s) => [
          { canonicalUrl: { contains: s, mode: "insensitive" as const } },
          { sourceUrl: { contains: s, mode: "insensitive" as const } },
        ]),
      ],
    },
    select: { id: true },
  });

  console.log(`[jyotishyam] feeds=${feeds.length} stories=${stories.length} ingest=${ingest.length}`);
  for (const f of feeds) console.log(`  feed: ${f.active ? "ON " : "off"} ${f.name}  ${f.feedUrl}`);
  for (const s of stories.slice(0, 15)) console.log(`  story: ${s.status}  ${s.sourceUrl ?? s.id}`);
  if (stories.length > 15) console.log(`  … +${stories.length - 15} more stories`);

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
    console.log(`[jyotishyam] deleted stories=${storyIds.length}`);
  }

  if (ingest.length) {
    await prisma.ingestItem.deleteMany({ where: { id: { in: ingest.map((i) => i.id) } } });
    console.log(`[jyotishyam] deleted ingest=${ingest.length}`);
  }

  if (feedIds.length) {
    await prisma.ingestItem.deleteMany({ where: { sourceFeedId: { in: feedIds } } });
    await prisma.story.updateMany({
      where: { sourceFeedId: { in: feedIds } },
      data: { sourceFeedId: null },
    });
    await prisma.sourceFeed.deleteMany({ where: { id: { in: feedIds } } });
    console.log(`[jyotishyam] deleted feeds=${feedIds.length}`);
  }

  await prisma.category.updateMany({
    where: { slug: "astrology" },
    data: { active: false },
  });
  console.log("[jyotishyam] astrology category active=false");
  console.log("[jyotishyam] done — pipeline also skips /jyotishyam/ URLs going forward");
}

main()
  .then(() => prisma.$disconnect())
  .then(() => process.exit(0))
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
