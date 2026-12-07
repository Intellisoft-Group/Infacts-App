import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { currentUser, str, wrap } from "@/lib/http";
import { listNearYouStories } from "@/lib/feed";
import { readerCategoryWhere } from "@/lib/reader-content";

export const dynamic = "force-dynamic";

/** Near-you shelf (reverse-tree + language) plus category chips. */
export const GET = wrap(async (req) => {
  const user = await currentUser(req);
  const sp = new URL(req.url).searchParams;
  const language = str(sp.get("language") ?? undefined, 5) || user?.language || "";
  const locationId =
    str(sp.get("locationId") ?? undefined, 64) || user?.locationId || undefined;

  const items = await listNearYouStories({
    userId: user?.id,
    language,
    locationId,
    take: 24,
  });

  const categories = await prisma.category.findMany({
    where: readerCategoryWhere(),
    orderBy: { sortOrder: "asc" },
  });
  return json({
    items,
    categories: categories.map((c) => ({
      id: c.id,
      slug: c.slug,
      name: c.nameEn,
      nameEn: c.nameEn,
      nameTe: c.nameTe,
      nameHi: c.nameHi,
      icon: c.icon,
    })),
  });
});
