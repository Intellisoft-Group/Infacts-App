import { notFound } from "next/navigation";
import { requirePage } from "@/lib/admin-guard";
import { prisma } from "@/lib/prisma";
import { loadEditorData } from "@/lib/editor-data";
import { publicMediaUrl } from "@/lib/media-url";
import PostEditor from "@/components/admin/PostEditor";

export const metadata = { title: "Edit news article" };
export const dynamic = "force-dynamic";

export default async function EditPost({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { canEdit, ctx } = await requirePage("editor");
  const s = await prisma.story.findUnique({
    where: { id },
    include: { editions: true, sourceFeed: { select: { language: true } } },
  });
  if (!s) notFound();
  const data = await loadEditorData(ctx, s.locationId);
  const preferredLang = s.sourceFeed?.language || s.editions.find((e) => e.headline.trim() || e.body.trim())?.language || "en";
  return (
    <PostEditor
      key={s.updatedAt.toISOString()}
      canEdit={canEdit}
      categories={data.categories}
      locations={data.locations}
      userCounts={data.userCounts}
      totalReaders={data.totalReaders}
      byline={data.byline}
      scope={data.scope}
      preferredLang={preferredLang}
      story={{
        id: s.id,
        status: s.status,
        kind: s.kind,
        reach: s.reach,
        categoryId: s.categoryId ?? "",
        locationId: s.locationId ?? "",
        heroUrl: publicMediaUrl(s.heroUrl) ?? "",
        videoUrl: s.videoUrl ?? "",
        sourceUrl: s.sourceUrl ?? "",
        breaking: s.breaking,
        pushOnPublish: s.pushOnPublish,
        legalHold: s.legalHold,
        scheduledAt: s.scheduledAt?.toISOString() ?? "",
        publishedAt: s.publishedAt?.toISOString() ?? "",
        createdAt: s.createdAt.toISOString(),
        rejectedReason: s.rejectedReason,
        editions: s.editions.map((e) => ({ language: e.language, headline: e.headline, body: e.body })),
        viewCount: s.viewCount,
        likeCount: s.likeCount,
        dislikeCount: s.dislikeCount,
        commentCount: s.commentCount,
        saveCount: s.saveCount,
        shareCount: s.shareCount,
      }}
    />
  );
}
