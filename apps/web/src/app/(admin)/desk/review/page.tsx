import { prisma } from "@/lib/prisma";
import { requirePage } from "@/lib/admin-guard";
import { editionWordTotal } from "@/lib/api";
import { bestEdition } from "@/lib/serializers";
import { publicMediaUrl } from "@/lib/media-url";
import { feedDisplayName } from "@/lib/feed-label";
import ReviewQueue from "@/components/admin/ReviewQueue";

export const metadata = { title: "Review queue" };
export const dynamic = "force-dynamic";

/** Max stories loaded into the review queue at once (oldest first); the rest wait their turn. */
const LIMIT = 50;

export default async function ReviewPage() {
  const { canEdit } = await requirePage("review");
  const [stories, storyTotal, apps] = await Promise.all([
    prisma.story.findMany({
      where: { status: "IN_REVIEW" },
      orderBy: { createdAt: "asc" },
      take: LIMIT,
      include: {
        editions: true,
        category: true,
        location: true,
        author: true,
        sourceFeed: { include: { publisher: { select: { name: true } } } },
      },
    }),
    prisma.story.count({ where: { status: "IN_REVIEW" } }),
    prisma.contributorApplication.findMany({
      where: { status: "UNDER_REVIEW" },
      orderBy: { updatedAt: "asc" },
      include: { user: { select: { phone: true } } },
    }),
  ]);

  // contributor track record, shown next to the story being reviewed
  const authorIds = Array.from(new Set(stories.map((s) => s.authorId).filter((x): x is string => !!x)));
  const past = authorIds.length
    ? await prisma.story.groupBy({
        by: ["authorId", "status"],
        where: { authorId: { in: authorIds }, status: { in: ["PUBLISHED", "REJECTED"] } },
        _count: { _all: true },
        _avg: { viewCount: true },
      })
    : [];
  const stat = (id: string | null) => {
    if (!id) return null;
    const pub = past.find((p) => p.authorId === id && p.status === "PUBLISHED");
    const rej = past.find((p) => p.authorId === id && p.status === "REJECTED");
    const p = pub?._count._all ?? 0;
    const r = rej?._count._all ?? 0;
    return { published: p, approval: p + r > 0 ? Math.round((p / (p + r)) * 100) : null, avgViews: Math.round(pub?._avg.viewCount ?? 0) };
  };

  return (
    <ReviewQueue
      canEdit={canEdit}
      limit={LIMIT}
      total={storyTotal}
      stories={stories.map((s) => {
        const e = bestEdition(s, s.sourceFeed?.language);
        return {
          id: s.id,
          headline: e?.headline ?? "(untitled)",
          body: e?.body ?? "",
          wordCount: e ? editionWordTotal(e.headline, e.body) : 0,
          langs: s.editions.map((x) => x.language),
          lang: e?.language ?? s.sourceFeed?.language ?? null,
          author: s.author?.name ?? null,
          authorKind: s.author?.kind ?? null,
          authorSince: s.author?.createdAt.toISOString() ?? null,
          stats: stat(s.authorId),
          category: s.category?.nameEn ?? null,
          location: s.location?.name ?? null,
          reach: s.reach,
          heroUrl: publicMediaUrl(s.heroUrl),
          sourceUrl: s.sourceUrl,
          origin: s.origin,
          sourceFeed: feedDisplayName(s.sourceFeed),
          autoScore: s.autoScore ?? null,
          imageOrigin: s.imageOrigin ?? null,
          createdAt: s.createdAt.toISOString(),
        };
      })}
      apps={apps.map((a) => ({
        id: a.id,
        fullName: a.fullName,
        phone: a.user.phone,
        city: a.city,
        languages: a.languages,
        about: a.about,
        status: a.status,
        updatedAt: a.updatedAt.toISOString(),
        idFrontUrl: publicMediaUrl(a.idFrontUrl),
        idBackUrl: publicMediaUrl(a.idBackUrl),
        selfieUrl: publicMediaUrl(a.selfieUrl),
      }))}
    />
  );
}
