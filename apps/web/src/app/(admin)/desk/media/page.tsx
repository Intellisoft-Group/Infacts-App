import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requirePage } from "@/lib/admin-guard";
import { Kpi, PageHeader, fmtNum } from "@/components/admin/ui";
import MediaLibrary from "@/components/admin/MediaLibrary";

export const metadata = { title: "News media" };
export const dynamic = "force-dynamic";

const newsWhere: Prisma.MediaAssetWhereInput = {
  OR: [{ objectKey: null }, { NOT: { objectKey: { startsWith: "kyc/" } } }],
};

export default async function MediaPage() {
  const { canEdit } = await requirePage("media");
  const week = new Date(Date.now() - 7 * 86_400_000);
  const [total, recent, images, av] = await Promise.all([
    prisma.mediaAsset.count({ where: newsWhere }),
    prisma.mediaAsset.count({ where: { AND: [newsWhere, { createdAt: { gte: week } }] } }),
    prisma.mediaAsset.count({ where: { AND: [newsWhere, { mimeType: { startsWith: "image/" } }] } }),
    prisma.mediaAsset.count({
      where: {
        AND: [
          newsWhere,
          { OR: [{ mimeType: { startsWith: "video/" } }, { mimeType: { startsWith: "audio/" } }] },
        ],
      },
    }),
  ]);

  return (
    <>
      <PageHeader
        title="News media"
        subtitle="Story heroes, ingest images, and desk uploads — select multiple to delete from storage."
      />
      <div className="grid-kpi">
        <Kpi compact label="Files" value={fmtNum(total)} />
        <Kpi compact label="Added this week" value={fmtNum(recent)} />
        <Kpi compact label="Images" value={fmtNum(images)} />
        <Kpi compact label="Video & audio" value={fmtNum(av)} />
      </div>
      <MediaLibrary canEdit={canEdit} scope="news" />
    </>
  );
}
