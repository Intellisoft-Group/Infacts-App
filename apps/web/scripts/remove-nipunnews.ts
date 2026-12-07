/**
 * Remove Nipun News publisher + feeds (+ ingest queue). Unlinks stories by default.
 *
 *   cd apps/web && npm run db:remove-nipunnews
 *   cd apps/web && npm run db:remove-nipunnews -- --apply
 *   cd apps/web && npm run db:remove-nipunnews -- --apply --purge-stories
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const apply = process.argv.includes("--apply");
const purgeStories = process.argv.includes("--purge-stories");

const PUBLISHER_NAME = "Nipun News";
const FEED_URL = "https://nipunnews.com/feed.xml";
const SITE = "nipunnews.com";

async function main() {
  const publishers = await prisma.sourcePublisher.findMany({
    where: {
      OR: [
        { name: { equals: PUBLISHER_NAME, mode: "insensitive" } },
        { siteUrl: { contains: SITE, mode: "insensitive" } },
      ],
    },
    select: { id: true, name: true, siteUrl: true },
  });

  const feeds = await prisma.sourceFeed.findMany({
    where: {
      OR: [
        { feedUrl: { contains: SITE, mode: "insensitive" } },
        { siteUrl: { contains: SITE, mode: "insensitive" } },
        { name: { contains: "Nipun", mode: "insensitive" } },
        { publisherId: { in: publishers.map((p) => p.id) } },
      ],
    },
    select: { id: true, name: true, feedUrl: true, publisherId: true },
  });

  const feedIds = feeds.map((f) => f.id);
  const ingestCount = feedIds.length
    ? await prisma.ingestItem.count({ where: { sourceFeedId: { in: feedIds } } })
    : 0;
  const storyCount = feedIds.length
    ? await prisma.story.count({ where: { sourceFeedId: { in: feedIds } } })
    : 0;

  console.log(`[nipun] publishers=${publishers.length} feeds=${feeds.length} ingest=${ingestCount} stories=${storyCount}`);
  for (const p of publishers) console.log(`  publisher: ${p.name} (${p.id}) ${p.siteUrl ?? ""}`);
  for (const f of feeds) console.log(`  feed: ${f.name}  ${f.feedUrl}`);

  if (!publishers.length && !feeds.length) {
    console.log("[nipun] nothing to remove");
    return;
  }

  if (!apply) {
    console.log("\nDry-run. Re-run with --apply to delete. Add --purge-stories to delete linked stories too.");
    return;
  }

  if (feedIds.length) {
    if (purgeStories) {
      const stories = await prisma.story.findMany({
        where: { sourceFeedId: { in: feedIds } },
        select: { id: true },
      });
      const storyIds = stories.map((s) => s.id);
      if (storyIds.length) {
        await prisma.storyEdition.deleteMany({ where: { storyId: { in: storyIds } } });
        // Clear FKs that block story delete if any media/etc. stay — use cascade where possible
        await prisma.story.updateMany({
          where: { id: { in: storyIds } },
          data: { ingestItemId: null, sourceFeedId: null },
        });
        await prisma.story.deleteMany({ where: { id: { in: storyIds } } });
        console.log(`[nipun] purged stories=${storyIds.length}`);
      }
    } else {
      await prisma.story.updateMany({
        where: { sourceFeedId: { in: feedIds } },
        data: { sourceFeedId: null, ingestItemId: null },
      });
      console.log(`[nipun] unlinked stories=${storyCount}`);
    }

    // Drop ingest rows that still point at these feeds (stories already unlinked)
    await prisma.ingestItem.deleteMany({ where: { sourceFeedId: { in: feedIds } } });
    await prisma.sourceFeed.deleteMany({ where: { id: { in: feedIds } } });
    console.log(`[nipun] deleted feeds=${feedIds.length} ingest≈${ingestCount}`);
  }

  // Also catch orphan feed by exact URL if publisher list was empty
  await prisma.sourceFeed.deleteMany({ where: { feedUrl: FEED_URL } }).catch(() => null);

  const pubIds = publishers.map((p) => p.id);
  if (pubIds.length) {
    // Any leftover feeds still attached
    await prisma.sourceFeed.updateMany({
      where: { publisherId: { in: pubIds } },
      data: { publisherId: null },
    });
    await prisma.sourcePublisher.deleteMany({ where: { id: { in: pubIds } } });
    console.log(`[nipun] deleted publishers=${pubIds.length}`);
  }

  console.log("[nipun] done");
}

main()
  .then(() => prisma.$disconnect())
  .then(() => process.exit(0))
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
