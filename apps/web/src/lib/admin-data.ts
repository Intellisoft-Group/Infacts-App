import { prisma } from "./prisma";
import { bestEdition } from "./serializers";
import { getPayRules } from "./settings";

function dayKey(d: Date) {
  return d.toISOString().slice(0, 10);
}

function lastDays(n: number) {
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i--) out.push(dayKey(new Date(Date.now() - i * 86_400_000)));
  return out;
}

export async function viewSeries(days: number) {
  const since = new Date(Date.now() - days * 86_400_000);
  since.setUTCHours(0, 0, 0, 0);
  const rows = await prisma.storyView.findMany({
    where: { createdAt: { gte: since }, counted: true },
    select: { createdAt: true },
  });
  const map = new Map<string, number>();
  rows.forEach((r) => map.set(dayKey(r.createdAt), (map.get(dayKey(r.createdAt)) ?? 0) + 1));
  return lastDays(days).map((d) => ({ day: d, views: map.get(d) ?? 0 }));
}

export async function getDashboardStats() {
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const week = new Date(Date.now() - 7 * 86_400_000);
  const [
    publishedToday,
    inReview,
    drafts,
    scheduled,
    totalPublished,
    users,
    contributors,
    newUsers7d,
    views7d,
    openReports,
    openGrievances,
    openClaims,
    pendingApps,
    liveCampaigns,
    unbatched,
    batchesOpen,
    series,
    recent,
    audit,
  ] = await Promise.all([
    prisma.story.count({ where: { status: "PUBLISHED", publishedAt: { gte: startOfDay } } }),
    prisma.story.count({ where: { status: "IN_REVIEW" } }),
    prisma.story.count({ where: { status: "DRAFT" } }),
    prisma.story.count({ where: { status: "SCHEDULED" } }),
    prisma.story.count({ where: { status: "PUBLISHED" } }),
    prisma.user.count({ where: { guest: false, kind: "READER" } }),
    prisma.user.count({ where: { kind: "CONTRIBUTOR" } }),
    prisma.user.count({ where: { createdAt: { gte: week } } }),
    prisma.storyView.count({ where: { counted: true, createdAt: { gte: week } } }),
    prisma.storyReport.count({ where: { status: "open" } }),
    prisma.grievance.count({ where: { status: "open" } }),
    prisma.factCheckClaim.count({ where: { verdict: "CHECKING" } }),
    prisma.contributorApplication.count({ where: { status: "UNDER_REVIEW" } }),
    prisma.campaign.count({ where: { status: "LIVE" } }),
    prisma.earning.aggregate({ where: { payoutBatchId: null }, _sum: { amountInr: true } }),
    prisma.payoutBatch.aggregate({ where: { status: { in: ["PENDING", "PROCESSING"] } }, _sum: { totalInr: true } }),
    viewSeries(7),
    prisma.story.findMany({
      orderBy: { updatedAt: "desc" },
      take: 6,
      include: { editions: true, category: true },
    }),
    prisma.auditLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 8,
      include: { staff: { include: { user: { select: { name: true, email: true } } } } },
    }),
  ]);
  return {
    publishedToday,
    inReview,
    drafts,
    scheduled,
    totalPublished,
    users,
    contributors,
    newUsers7d,
    views7d,
    openReports,
    openGrievances,
    openClaims,
    pendingApps,
    liveCampaigns,
    pendingPayoutInr: (unbatched._sum.amountInr ?? 0) + (batchesOpen._sum.totalInr ?? 0),
    series,
    recent: recent.map((s) => ({
      id: s.id,
      status: s.status,
      headline: bestEdition(s)?.headline ?? "(untitled)",
      category: s.category?.nameEn ?? "—",
      updatedAt: s.updatedAt,
    })),
    audit: audit.map((a) => ({
      id: a.id,
      action: a.action,
      area: a.area,
      who: a.staff?.user.name ?? a.staff?.user.email ?? "system",
      createdAt: a.createdAt,
    })),
  };
}

export async function getAnalytics(days = 14) {
  const [series, top, cats, kinds, campaigns, reach, totals] = await Promise.all([
    viewSeries(days),
    prisma.story.findMany({
      where: { status: "PUBLISHED" },
      orderBy: { viewCount: "desc" },
      take: 10,
      include: { editions: true, category: true },
    }),
    prisma.story.groupBy({ by: ["categoryId"], where: { status: "PUBLISHED" }, _count: true, _sum: { viewCount: true } }),
    prisma.user.groupBy({ by: ["kind"], _count: true }),
    prisma.campaign.findMany({ select: { id: true, name: true, impressions: true, clicks: true, status: true } }),
    prisma.story.groupBy({ by: ["reach"], where: { status: "PUBLISHED" }, _count: true }),
    prisma.story.aggregate({
      where: { status: "PUBLISHED" },
      _sum: {
        viewCount: true,
        likeCount: true,
        dislikeCount: true,
        commentCount: true,
        saveCount: true,
        shareCount: true,
      },
    }),
  ]);
  const catRows = await prisma.category.findMany();
  const catName = new Map(catRows.map((c) => [c.id, c.nameEn]));
  return {
    series,
    top: top.map((s) => ({
      id: s.id,
      headline: bestEdition(s)?.headline ?? "(untitled)",
      category: s.category?.nameEn ?? "—",
      views: s.viewCount,
      likes: s.likeCount,
      dislikes: s.dislikeCount,
      comments: s.commentCount,
      saves: s.saveCount,
      shares: s.shareCount,
    })),
    categories: cats
      .map((c) => ({ name: c.categoryId ? catName.get(c.categoryId) ?? "—" : "Uncategorised", stories: c._count, views: c._sum.viewCount ?? 0 }))
      .sort((a, b) => b.views - a.views),
    users: kinds.map((k) => ({ kind: k.kind, count: k._count })),
    campaigns: campaigns.map((c) => ({
      ...c,
      ctr: c.impressions ? Math.round((c.clicks / c.impressions) * 10000) / 100 : 0,
    })),
    reach: reach.map((r) => ({ reach: r.reach, count: r._count })),
    totals: {
      views: totals._sum.viewCount ?? 0,
      likes: totals._sum.likeCount ?? 0,
      dislikes: totals._sum.dislikeCount ?? 0,
      comments: totals._sum.commentCount ?? 0,
      saves: totals._sum.saveCount ?? 0,
      shares: totals._sum.shareCount ?? 0,
    },
  };
}

export async function pendingByUser() {
  const rules = await getPayRules();
  const groups = await prisma.earning.groupBy({
    by: ["userId"],
    where: { payoutBatchId: null },
    _sum: { amountInr: true, viewCount: true },
  });
  const users = await prisma.user.findMany({
    where: { id: { in: groups.map((g) => g.userId) } },
    select: { id: true, name: true, phone: true, payoutProfile: { select: { upiId: true, pan: true } } },
  });
  const uMap = new Map(users.map((u) => [u.id, u]));
  return groups
    .map((g) => {
      const u = uMap.get(g.userId);
      const amount = Math.round((g._sum.amountInr ?? 0) * 100) / 100;
      return {
        userId: g.userId,
        name: u?.name ?? u?.phone ?? g.userId,
        upiId: u?.payoutProfile?.upiId ?? null,
        views: g._sum.viewCount ?? 0,
        amountInr: amount,
        eligible: amount >= rules.minPayoutINR && !!u?.payoutProfile?.upiId,
      };
    })
    .sort((a, b) => b.amountInr - a.amountInr);
}


/* ---------- sidebar badges (AdminNav red counts) ---------- */
/** Same content filter as admin-resources `forwards` list. */
function forwardsWhere() {
  return {
    OR: [{ claimText: { not: null } }, { claimUrl: { not: null } }, { imageUrl: { not: null } }],
  };
}

export async function getNavBadges() {
  const [review, forwards, reports, grievance, reporters, creative] = await Promise.all([
    prisma.story.count({ where: { status: "IN_REVIEW" } }),
    prisma.factCheckClaim.count({ where: { ...forwardsWhere(), verdict: "CHECKING" } }),
    prisma.storyReport.count({ where: { status: "open" } }),
    prisma.grievance.count({ where: { status: "open" } }),
    prisma.contributorApplication.count({ where: { status: "UNDER_REVIEW" } }),
    prisma.campaign.count({ where: { status: "IN_REVIEW" } }),
  ]);
  return { review, forwards, reports, grievance, reporters, creative };
}

/* ---------- AdminDashboard (8-03) ---------- */
export async function getDashboardView() {
  const now = Date.now();
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const startOfYesterday = new Date(startOfDay.getTime() - 86_400_000);
  const dayAgo = new Date(now - 86_400_000);
  const weekAgo = new Date(now - 7 * 86_400_000);
  const prevWeekAgo = new Date(now - 14 * 86_400_000);
  const [publishedToday, publishedYesterday, queue, queueTotal, viewsDay, viewsWeek, viewsPrevWeek, pushToday, series, topToday] =
    await Promise.all([
      prisma.story.count({ where: { status: "PUBLISHED", publishedAt: { gte: startOfDay } } }),
      prisma.story.count({ where: { status: "PUBLISHED", publishedAt: { gte: startOfYesterday, lt: startOfDay } } }),
      prisma.story.findMany({
        where: { status: "IN_REVIEW" },
        orderBy: { createdAt: "asc" },
        take: 6,
        include: { editions: true, category: true, location: true, author: true },
      }),
      prisma.story.findMany({ where: { status: "IN_REVIEW" }, select: { createdAt: true } }),
      prisma.storyView.findMany({ where: { counted: true, createdAt: { gte: dayAgo } }, select: { userId: true, deviceId: true } }),
      prisma.storyView.count({ where: { counted: true, createdAt: { gte: weekAgo } } }),
      prisma.storyView.count({ where: { counted: true, createdAt: { gte: prevWeekAgo, lt: weekAgo } } }),
      prisma.pushCampaign.count({ where: { sentAt: { gte: startOfDay } } }),
      viewSeries(7),
      prisma.story.findMany({
        where: { status: "PUBLISHED" },
        orderBy: [{ viewCount: "desc" }, { publishedAt: "desc" }],
        take: 4,
        include: { editions: true, category: true },
      }),
    ]);
  const readers = new Set(viewsDay.map((v) => v.userId ?? v.deviceId ?? "")).size;
  const older30 = queueTotal.filter((s) => now - s.createdAt.getTime() > 30 * 60_000).length;
  return {
    publishedToday,
    publishedDelta: publishedToday - publishedYesterday,
    waiting: queueTotal.length,
    older30,
    readers,
    weekDeltaPct: viewsPrevWeek ? Math.round(((viewsWeek - viewsPrevWeek) / viewsPrevWeek) * 1000) / 10 : null,
    viewsWeek,
    pushToday,
    series,
    top: topToday.map((s) => ({
      id: s.id,
      title: bestEdition(s)?.headline ?? "(untitled)",
      category: s.category?.nameEn ?? "—",
      langs: s.editions.map((e) => ({ en: "English", te: "Telugu", hi: "Hindi", ta: "Tamil", kn: "Kannada" } as Record<string, string>)[e.language] ?? e.language.toUpperCase()),
    })),
    queue: queue.map((s) => ({
      id: s.id,
      title: bestEdition(s)?.headline ?? "(untitled)",
      reporter: s.author?.name ?? "—",
      location: s.location?.name ?? "—",
      category: s.category?.nameEn ?? "—",
      createdAt: s.createdAt,
    })),
  };
}

export { timeAgo } from "./time-ago";
