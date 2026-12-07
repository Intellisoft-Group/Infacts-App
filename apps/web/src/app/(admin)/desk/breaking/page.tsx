import { prisma } from "@/lib/prisma";
import { requirePage } from "@/lib/admin-guard";
import { bestEdition } from "@/lib/serializers";
import { PageHeader } from "@/components/admin/ui";
import BreakingDesk from "@/components/admin/BreakingDesk";

export const metadata = { title: "Breaking news" };
export const dynamic = "force-dynamic";

export default async function BreakingPage() {
  const { canEdit } = await requirePage("breaking");
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const [stories, categories, locations, pinnedNow, pinnedToday, pushToday, waiting] = await Promise.all([
    prisma.story.findMany({
      where: { breaking: true },
      orderBy: { updatedAt: "desc" },
      take: 30,
      include: { editions: true, location: true, author: true },
    }),
    prisma.category.findMany({ where: { active: true }, orderBy: { sortOrder: "asc" }, select: { id: true, nameEn: true } }),
    prisma.location.findMany({ where: { level: "STATE" }, orderBy: { name: "asc" }, select: { id: true, name: true, level: true, parentId: true } }),
    prisma.story.count({ where: { breaking: true, status: "PUBLISHED" } }),
    prisma.story.count({ where: { breaking: true, publishedAt: { gte: start } } }),
    prisma.story.count({ where: { breaking: true, pushOnPublish: true, publishedAt: { gte: start } } }),
    prisma.story.count({ where: { breaking: true, status: "IN_REVIEW" } }),
  ]);
  return (
    <>
      <PageHeader title="Breaking news" />
      <BreakingDesk
        canEdit={canEdit}
        categories={categories}
        locations={locations}
        kpis={{ pinnedNow, pinnedToday, pushToday, waiting }}
        items={stories.map((s) => ({
          id: s.id,
          headline: bestEdition(s)?.headline ?? "(untitled)",
          status: s.status,
          publishedAt: s.publishedAt?.toISOString() ?? null,
          location: s.location?.name ?? null,
          editions: s.editions.map((e) => e.language),
          by: s.author?.name ?? null,
          push: s.pushOnPublish,
        }))}
      />
    </>
  );
}