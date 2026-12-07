import { prisma } from "@/lib/prisma";
import { requirePage } from "@/lib/admin-guard";
import { bestEdition } from "@/lib/serializers";
import { PageHeader } from "@/components/admin/ui";
import CurationBoard from "@/components/admin/CurationBoard";

export const metadata = { title: "Curation" };
export const dynamic = "force-dynamic";

export default async function CurationPage() {
  const { canEdit } = await requirePage("curation");
  const stories = await prisma.story.findMany({
    where: { status: "PUBLISHED" },
    orderBy: { publishedAt: "desc" },
    take: 60,
    include: { editions: true, category: true },
  });
  return (
    <>
      <PageHeader title="Feed curation">
        {canEdit && (
          <a href="#stories" className="btn primary">
            + Boost a story
          </a>
        )}
      </PageHeader>
      <CurationBoard
        canEdit={canEdit}
        items={stories.map((s) => ({
          id: s.id,
          headline: bestEdition(s)?.headline ?? "(untitled)",
          category: s.category?.nameEn ?? null,
          views: s.viewCount,
          publishedAt: s.publishedAt?.toISOString() ?? null,
          rank: s.curatedRank,
        }))}
      />
    </>
  );
}
