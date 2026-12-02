import { prisma } from "@/lib/prisma";
import { requirePage } from "@/lib/admin-guard";
import { Kpi, PageHeader, fmtNum } from "@/components/admin/ui";
import MediaLibrary from "@/components/admin/MediaLibrary";

export const metadata = { title: "Media library" };
export const dynamic = "force-dynamic";

export default async function MediaPage() {
  const { canEdit } = await requirePage("media");
  const week = new Date(Date.now() - 7 * 86_400_000);
  const [total, recent, images, av] = await Promise.all([
    prisma.mediaAsset.count(),
    prisma.mediaAsset.count({ where: { createdAt: { gte: week } } }),
    prisma.mediaAsset.count({ where: { mimeType: { startsWith: "image/" } } }),
    prisma.mediaAsset.count({
      where: { OR: [{ mimeType: { startsWith: "video/" } }, { mimeType: { startsWith: "audio/" } }] },
    }),
  ]);

  return (
    <>
      <PageHeader
        title="Media library"
        subtitle="Upload heroes and audio for stories — copy a URL when you need it in the editor."
      />
      <div className="grid-kpi">
        <Kpi compact label="Files" value={fmtNum(total)} />
        <Kpi compact label="Added this week" value={fmtNum(recent)} />
        <Kpi compact label="Images" value={fmtNum(images)} />
        <Kpi compact label="Video & audio" value={fmtNum(av)} />
      </div>
      <MediaLibrary canEdit={canEdit} />
    </>
  );
}
