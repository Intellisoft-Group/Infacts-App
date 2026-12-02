import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { wrap } from "@/lib/http";
import { readerCategoryWhere } from "@/lib/reader-content";

export const dynamic = "force-dynamic";

export const GET = wrap(async () => {
  const rows = await prisma.category.findMany({
    where: readerCategoryWhere(),
    orderBy: { sortOrder: "asc" },
  });
  return json({
    items: rows.map((c) => ({
      id: c.id,
      slug: c.slug,
      name: c.nameEn,
      nameEn: c.nameEn,
      nameTe: c.nameTe,
      nameHi: c.nameHi,
      nameTa: c.nameTa,
      icon: c.icon,
      sortOrder: c.sortOrder,
    })),
  });
});
