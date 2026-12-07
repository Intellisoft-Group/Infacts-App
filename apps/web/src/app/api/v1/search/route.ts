import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { currentUser, str, wrap } from "@/lib/http";
import { serializeStories, storyInclude } from "@/lib/serializers";
import { publishedWhere } from "@/lib/feed";
import { excludeHiddenCategories } from "@/lib/reader-content";
import { reachWhereForReader } from "@/lib/locations";

export const dynamic = "force-dynamic";

export const GET = wrap(async (req) => {
  const sp = new URL(req.url).searchParams;
  const q = str(sp.get("q") ?? undefined, 100);
  const language = str(sp.get("language") ?? undefined, 5);
  if (!q) return json({ items: [] });
  const user = await currentUser(req);
  const locationId =
    str(sp.get("locationId") ?? undefined, 64) || user?.locationId || undefined;
  const reachWhere = locationId ? await reachWhereForReader(locationId) : null;
  const rows = await prisma.story.findMany({
    where: {
      ...publishedWhere(),
      AND: [excludeHiddenCategories(), ...(reachWhere ? [reachWhere] : [])],
      editions: {
        some: {
          ...(language ? { language } : {}),
          OR: [
            { headline: { contains: q, mode: "insensitive" } },
            { body: { contains: q, mode: "insensitive" } },
          ],
        },
      },
    },
    orderBy: { publishedAt: "desc" },
    take: 30,
    include: storyInclude,
  });
  return json({
    items: await serializeStories(rows, user?.id, language || user?.language),
    q,
  });
});
