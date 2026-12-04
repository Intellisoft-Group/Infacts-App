import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { getAdEveryN } from "./settings";
import { getMaxAdsPerFeedPage, liveAds, publishDueCampaigns } from "./campaigns";
import {
  proximityContext,
  proximityScore,
  proximityTier,
  reachWhereForReader,
  type ProximityTier,
} from "./locations";
import { excludeHiddenCategories } from "./reader-content";
import { serializeAd, serializeStories, storyInclude, type StoryFull } from "./serializers";

export { liveAds } from "./campaigns";

export const FEED_PAGE_SIZE = 12;
/** Cap recent candidates before proximity + language ranking (wide pool for reverse-tree continuity). */
const FEED_CANDIDATE_CAP = 5000;

export function publishedWhere(): Prisma.StoryWhereInput {
  return { status: "PUBLISHED", publishedAt: { lte: new Date() }, legalHold: false };
}

export function istDayRange(date: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const start = new Date(`${date}T00:00:00+05:30`);
  if (Number.isNaN(start.getTime())) return null;
  return { gte: start, lt: new Date(start.getTime() + 86_400_000) };
}

type RankedRow = {
  id: string;
  locationId: string | null;
  reach: string;
  publishedAt: Date | null;
  viewCount: number;
  score: number;
  langMiss: number;
  tier: ProximityTier;
};

export async function buildFeed(opts: {
  userId?: string;
  page?: number;
  date?: string;
  category?: string;
  language?: string;
  pageSize?: number;
  /** Reader's place; when set, the feed is limited to national + nearby/relevant stories. */
  locationId?: string | null;
}) {
  await publishDueCampaigns();
  const page = Math.max(1, opts.page ?? 1);
  const pageSize = opts.pageSize ?? FEED_PAGE_SIZE;
  const filtered = !!(opts.date || opts.category);
  const lang = opts.language?.trim().toLowerCase() || "";

  const where: Prisma.StoryWhereInput = { ...publishedWhere() };
  const and: Prisma.StoryWhereInput[] = [excludeHiddenCategories()];
  const reachWhere = opts.locationId ? await reachWhereForReader(opts.locationId) : null;
  if (reachWhere) and.push(reachWhere);
  if (opts.date) {
    const r = istDayRange(opts.date);
    if (r) and.push({ publishedAt: r });
  }
  if (opts.category) {
    and.push({ OR: [{ categoryId: opts.category }, { category: { slug: opts.category } }] });
  }

  const langEditionFilter: Prisma.StoryWhereInput | null = lang
    ? { editions: { some: { language: lang } } }
    : null;

  let pinned: StoryFull[] = [];
  if (!filtered) {
    and.push({ curatedRank: null });
    if (page === 1) {
      pinned = await prisma.story.findMany({
        where: {
          ...publishedWhere(),
          curatedRank: { not: null },
          AND: [
            excludeHiddenCategories(),
            ...(reachWhere ? [reachWhere] : []),
            ...(langEditionFilter ? [langEditionFilter] : []),
          ],
        },
        orderBy: { curatedRank: "asc" },
        take: 5,
        include: storyInclude,
      });
    }
  }
  // Hard language filter: exclude stories with no edition in the requested language.
  if (langEditionFilter) and.push(langEditionFilter);
  if (and.length) where.AND = and;

  const { scores, descendantSet } = await proximityContext(opts.locationId);

  const candidateSelect = {
    id: true,
    locationId: true,
    reach: true,
    publishedAt: true,
    viewCount: true,
    editions: { select: { language: true } },
  } as const;

  // Rank: publishedAt desc first (latest on top), then proximity → viewCount.
  const recentPool = await prisma.story.findMany({
    where,
    orderBy: [{ publishedAt: "desc" }, { id: "desc" }],
    take: FEED_CANDIDATE_CAP,
    select: candidateSelect,
  });

  // Guarantee chosen-place stories are in the pool (avoid starvation by newer national items).
  let placeExact: typeof recentPool = [];
  if (opts.locationId) {
    placeExact = await prisma.story.findMany({
      where: { ...where, locationId: opts.locationId },
      orderBy: [{ publishedAt: "desc" }, { id: "desc" }],
      take: 200,
      select: candidateSelect,
    });
  }
  const byId = new Map<string, (typeof recentPool)[number]>();
  for (const c of [...placeExact, ...recentPool]) byId.set(c.id, c);
  const candidates = [...byId.values()];

  const ranked: RankedRow[] = candidates.map((c) => {
    const score = proximityScore(c.locationId, c.reach, scores, descendantSet);
    return {
      id: c.id,
      locationId: c.locationId,
      reach: c.reach,
      publishedAt: c.publishedAt,
      viewCount: c.viewCount ?? 0,
      score,
      langMiss: 0,
      tier: proximityTier(score),
    };
  });

  ranked.sort((a, b) => {
    const ta = a.publishedAt?.getTime() ?? 0;
    const tb = b.publishedAt?.getTime() ?? 0;
    if (tb !== ta) return tb - ta;
    if (a.score !== b.score) return a.score - b.score;
    if (b.viewCount !== a.viewCount) return b.viewCount - a.viewCount;
    return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
  });

  const start = (page - 1) * pageSize;
  const pageRows = ranked.slice(start, start + pageSize + 1);
  const hasMore = pageRows.length > pageSize;
  const pageSlice = pageRows.slice(0, pageSize);
  const tierById = new Map(pageSlice.map((r) => [r.id, r.tier]));

  const pageIds = pageSlice.map((r) => r.id);
  const hydrated =
    pageIds.length === 0
      ? []
      : await prisma.story.findMany({
          where: { id: { in: pageIds } },
          include: storyInclude,
        });
  const hydratedById = new Map(hydrated.map((s) => [s.id, s]));
  const ordered = pageIds.map((id) => hydratedById.get(id)).filter(Boolean) as StoryFull[];

  // Strengthen ID dedupe across pinned + ranked page rows.
  const seenStory = new Set<string>();
  const stories: StoryFull[] = [];
  for (const s of [...pinned, ...ordered]) {
    if (seenStory.has(s.id)) continue;
    seenStory.add(s.id);
    stories.push(s);
  }
  const serialized = await serializeStories(stories, opts.userId, opts.language);
  const withTier = serialized.map((story) => {
    const pinnedHit = pinned.some((p) => p.id === story.id);
    const tier = pinnedHit ? ("local" as ProximityTier) : tierById.get(story.id) ?? "national";
    return { ...story, proximity: tier };
  });

  const everyN = await getAdEveryN();
  const maxAds = await getMaxAdsPerFeedPage();
  const ads = await liveAds({ locationId: opts.locationId });
  const items: Array<
    { type: "story"; story: (typeof withTier)[number] } | { type: "ad"; ad: ReturnType<typeof serializeAd> }
  > = [];
  const usedAds: string[] = [];
  const offset = (page - 1) * pageSize;
  withTier.forEach((story, i) => {
    items.push({ type: "story", story });
    const position = offset + i + 1;
    if (ads.length && usedAds.length < maxAds && position % everyN === 0) {
      const ad = ads[(position / everyN - 1) % ads.length];
      usedAds.push(ad.id);
      items.push({ type: "ad", ad: serializeAd(ad) });
    }
  });
  if (usedAds.length) {
    // Feed serve only — true view impressions come from POST /ads/[id]/impression.
    const counts = new Map<string, number>();
    for (const id of usedAds) counts.set(id, (counts.get(id) ?? 0) + 1);
    await Promise.all(
      [...counts.entries()].map(([id, n]) =>
        prisma.campaign.update({ where: { id }, data: { served: { increment: n } } }),
      ),
    );
  }
  return {
    items,
    page,
    hasMore,
    nextPage: hasMore ? page + 1 : null,
    adEvery: everyN,
    // Full LIVE set (not only slotted on this page) so clients can purge deleted/paused ads.
    liveAdIds: ads.map((a) => a.id),
  };
}

const NEAR_YOU_CANDIDATE_CAP = 1500;

/**
 * Discover “Top stories near you”.
 * Rank (with reader place): reverse location tree (exact → mandal → district → state → national),
 * then viewCount desc, then publishedAt. Hard language filter. No ads.
 */
export async function listNearYouStories(opts: {
  userId?: string;
  language?: string | null;
  locationId?: string | null;
  take?: number;
}) {
  const lang = opts.language?.trim().toLowerCase() || "";
  // Language required — never mix editions for “near you”.
  if (!lang) return [];

  const take = Math.min(48, Math.max(1, opts.take ?? 24));
  const and: Prisma.StoryWhereInput[] = [
    excludeHiddenCategories(),
    { editions: { some: { language: lang } } },
  ];
  const reachWhere = opts.locationId ? await reachWhereForReader(opts.locationId) : null;
  if (reachWhere) and.push(reachWhere);

  const where: Prisma.StoryWhereInput = {
    ...publishedWhere(),
    AND: and,
  };

  const candidateSelect = {
    id: true,
    locationId: true,
    reach: true,
    publishedAt: true,
    viewCount: true,
  } as const;

  // No place: language-only — views then recency (not fake “near”).
  if (!opts.locationId) {
    const rows = await prisma.story.findMany({
      where,
      orderBy: [{ viewCount: "desc" }, { publishedAt: "desc" }, { id: "desc" }],
      take,
      include: storyInclude,
    });
    return serializeStories(rows, opts.userId, lang);
  }

  const { scores, descendantSet } = await proximityContext(opts.locationId);

  // Three pools so reverse-tree + views aren’t starved by “recent only”:
  // exact place, top-viewed in reach, and recent in reach.
  const [placeExact, topViewed, recentPool] = await Promise.all([
    prisma.story.findMany({
      where: { ...where, locationId: opts.locationId },
      orderBy: [{ viewCount: "desc" }, { publishedAt: "desc" }, { id: "desc" }],
      take: 120,
      select: candidateSelect,
    }),
    prisma.story.findMany({
      where,
      orderBy: [{ viewCount: "desc" }, { publishedAt: "desc" }, { id: "desc" }],
      take: 300,
      select: candidateSelect,
    }),
    prisma.story.findMany({
      where,
      orderBy: [{ publishedAt: "desc" }, { id: "desc" }],
      take: NEAR_YOU_CANDIDATE_CAP,
      select: candidateSelect,
    }),
  ]);

  const byId = new Map<string, (typeof recentPool)[number]>();
  for (const c of [...placeExact, ...topViewed, ...recentPool]) byId.set(c.id, c);
  const ranked = [...byId.values()].map((c) => {
    const score = proximityScore(c.locationId, c.reach, scores, descendantSet);
    return {
      id: c.id,
      publishedAt: c.publishedAt,
      viewCount: c.viewCount ?? 0,
      score,
      tier: proximityTier(score),
    };
  });

  // Exact place (0) → nearby towns (0.5) → mandal → district → state → national (10),
  // then most-viewed, then newest.
  ranked.sort((a, b) => {
    if (a.score !== b.score) return a.score - b.score;
    if (b.viewCount !== a.viewCount) return b.viewCount - a.viewCount;
    const ta = a.publishedAt?.getTime() ?? 0;
    const tb = b.publishedAt?.getTime() ?? 0;
    if (tb !== ta) return tb - ta;
    return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
  });

  const pageIds = ranked.slice(0, take).map((r) => r.id);
  if (pageIds.length === 0) return [];
  const tierById = new Map(ranked.slice(0, take).map((r) => [r.id, r.tier]));

  const hydrated = await prisma.story.findMany({
    where: { id: { in: pageIds } },
    include: storyInclude,
  });
  const hydratedById = new Map(hydrated.map((s) => [s.id, s]));
  const ordered = pageIds.map((id) => hydratedById.get(id)).filter(Boolean) as StoryFull[];
  const serialized = await serializeStories(ordered, opts.userId, lang);
  return serialized.map((story) => ({
    ...story,
    proximity: tierById.get(story.id) ?? "national",
  }));
}
