import { notFound } from "next/navigation";
import { requirePage } from "@/lib/admin-guard";
import { prisma } from "@/lib/prisma";
import { loadEditorData } from "@/lib/editor-data";
import { feedDisplayName } from "@/lib/feed-label";
import { publicMediaUrl } from "@/lib/media-url";
import PostEditor from "@/components/admin/PostEditor";

export const metadata = { title: "Edit news article" };
export const dynamic = "force-dynamic";

export default async function EditPost({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { canEdit, ctx } = await requirePage("editor");
  const s = await prisma.story.findUnique({
    where: { id },
    include: {
      editions: true,
      author: {
        select: {
          name: true,
          kind: true,
          verifiedStaff: true,
          staff: { select: { role: { select: { name: true } } } },
        },
      },
      sourceFeed: {
        select: {
          id: true,
          name: true,
          language: true,
          feedUrl: true,
          publisher: { select: { id: true, name: true } },
        },
      },
      ingestItem: { select: { sourceUrl: true, canonicalUrl: true } },
    },
  });
  if (!s) notFound();
  const data = await loadEditorData(ctx, s.locationId);
  const authorDesignation =
    s.author?.staff?.role?.name ??
    (s.author?.kind === "CONTRIBUTOR" ? "Contributor" : s.author?.verifiedStaff ? "Infacts Desk" : null) ??
    data.designation;
  const authorVerified = s.author ? !!s.author.verifiedStaff : data.verified;
  const authorByline = (() => {
    if (!s.author?.name?.trim()) return data.byline;
    const n = s.author.name.trim();
    const parts = n.split(/\s+/).filter(Boolean);
    return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.` : n;
  })();
  const preferredLang = s.sourceFeed?.language || s.editions.find((e) => e.headline.trim() || e.body.trim())?.language || "en";
  const articleUrl =
    s.sourceUrl?.trim() || s.ingestItem?.sourceUrl?.trim() || s.ingestItem?.canonicalUrl?.trim() || null;
  const sourceOrigin = s.sourceFeed
    ? {
        label: feedDisplayName(s.sourceFeed) || s.sourceFeed.name,
        language: s.sourceFeed.language,
        feedUrl: s.sourceFeed.feedUrl,
        articleUrl,
      }
    : {
        label: "Desk (manual)",
        language: null as string | null,
        feedUrl: null as string | null,
        articleUrl,
      };
  return (
    <PostEditor
      key={s.updatedAt.toISOString()}
      canEdit={canEdit}
      categories={data.categories}
      locations={data.locations}
      userCounts={data.userCounts}
      totalReaders={data.totalReaders}
      byline={authorByline}
      designation={authorDesignation}
      verified={authorVerified}
      scope={data.scope}
      preferredLang={preferredLang}
      sourceOrigin={sourceOrigin}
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
