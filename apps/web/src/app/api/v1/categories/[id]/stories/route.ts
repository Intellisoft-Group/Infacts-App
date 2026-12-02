import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { currentUser, int, str, wrap, type IdCtx } from "@/lib/http";
import { serializeStories, storyInclude } from "@/lib/serializers";
import { publishedWhere, FEED_PAGE_SIZE } from "@/lib/feed";
import { excludeHiddenCategories, READER_HIDDEN_CATEGORY_SLUGS } from "@/lib/reader-content";
import { reachWhereForReader } from "@/lib/locations";
import { publishDueStories } from "@/lib/stories";

export const dynamic = "force-dynamic";

export const GET = wrap<IdCtx>(async (req, { params }) => {
  const { id } = await params;
  await publishDueStories();
  const user = await currentUser(req);
  const sp = new URL(req.url).searchParams;
  const page = int(sp.get("page"), 1, 1, 10_000);
  const language =
    (str(sp.get("language") ?? undefined, 5) || user?.language || "").trim().toLowerCase() ||
    undefined;
  const locationId =
    str(sp.get("locationId") ?? undefined, 64) || user?.locationId || undefined;
  const cat = await prisma.category.findFirst({
    where: { OR: [{ id }, { slug: id }] },
    select: { slug: true },
  });
  if (cat && (READER_HIDDEN_CATEGORY_SLUGS as readonly string[]).includes(cat.slug)) {
    return json({ items: [], page });
  }
  const reachWhere = locationId ? await reachWhereForReader(locationId) : null;
  const rows = await prisma.story.findMany({
    where: {
      ...publishedWhere(),
      AND: [
        excludeHiddenCategories(),
        ...(reachWhere ? [reachWhere] : []),
        // Match main feed: only stories with an edition in the reader language.
        ...(language ? [{ editions: { some: { language } } }] : []),
        { OR: [{ categoryId: id }, { category: { slug: id } }] },
      ],
    },
    orderBy: { publishedAt: "desc" },
    skip: (page - 1) * FEED_PAGE_SIZE,
    take: FEED_PAGE_SIZE,
    include: storyInclude,
  });
  return json({ items: await serializeStories(rows, user?.id, language), page });
});
