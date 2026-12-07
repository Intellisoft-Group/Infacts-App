import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { int, str, wrap } from "@/lib/http";
import { requireStaff } from "@/lib/admin-guard";
import {
  activeCutoff,
  deriveActivityStatus,
  onlineCutoff,
  type ActivityStatus,
} from "@/lib/reader-activity";

export const dynamic = "force-dynamic";

const ACTIVITY_FILTERS = new Set<ActivityStatus>([
  "online",
  "active",
  "inactive",
  "not_installed",
]);

function activityWhere(activity: ActivityStatus, now = new Date()): Prisma.UserWhereInput {
  const onlineSince = onlineCutoff(now);
  const activeSince = activeCutoff(now);
  switch (activity) {
    case "not_installed":
      return { fcmTokens: { none: {} } };
    case "online":
      return { fcmTokens: { some: { activeOnFeedAt: { gte: onlineSince } } } };
    case "active":
      return {
        AND: [
          { fcmTokens: { some: {} } },
          { fcmTokens: { none: { activeOnFeedAt: { gte: onlineSince } } } },
          { lastSeenAt: { gte: activeSince } },
        ],
      };
    case "inactive":
      return {
        AND: [
          { fcmTokens: { some: {} } },
          { fcmTokens: { none: { activeOnFeedAt: { gte: onlineSince } } } },
          { OR: [{ lastSeenAt: null }, { lastSeenAt: { lt: activeSince } }] },
        ],
      };
    default:
      return {};
  }
}

export const GET = wrap(async (req) => {
  await requireStaff(req, "users", "view");
  const sp = new URL(req.url).searchParams;
  const page = int(sp.get("page"), 1, 1, 100000);
  const limit = int(sp.get("limit"), 30, 1, 200);
  const where: Prisma.UserWhereInput = {};
  const kind = str(sp.get("kind") ?? undefined, 20);
  if (kind) where.kind = kind as never;
  if (sp.get("guest") === "1") where.guest = true;
  if (sp.get("guest") === "0") where.guest = false;
  const q = str(sp.get("q") ?? undefined, 80);
  if (q) {
    where.OR = [
      { name: { contains: q, mode: "insensitive" } },
      { phone: { contains: q } },
      { email: { contains: q, mode: "insensitive" } },
    ];
  }
  const activityRaw = str(sp.get("activity") ?? undefined, 20);
  const activity =
    activityRaw && ACTIVITY_FILTERS.has(activityRaw as ActivityStatus)
      ? (activityRaw as ActivityStatus)
      : null;
  if (activity) {
    where.AND = [...(Array.isArray(where.AND) ? where.AND : where.AND ? [where.AND] : []), activityWhere(activity)];
  }

  const now = new Date();
  const onlineSince = onlineCutoff(now);
  const activeSince = activeCutoff(now);

  const [rows, total] = await Promise.all([
    prisma.user.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
      select: {
        id: true,
        name: true,
        gender: true,
        profileCompletedAt: true,
        phone: true,
        email: true,
        kind: true,
        language: true,
        guest: true,
        lastLoginAt: true,
        lastLoginPhone: true,
        lastSeenAt: true,
        createdAt: true,
        location: { select: { name: true } },
        fcmTokens: {
          select: { platform: true, activeOnFeedAt: true },
        },
        _count: { select: { likes: true, saves: true, history: true, fcmTokens: true } },
      },
    }),
    prisma.user.count({ where }),
  ]);

  const items = rows.map((u) => {
    const tokenCount = u._count.fcmTokens;
    const onlineNow = u.fcmTokens.some(
      (t) => t.activeOnFeedAt && t.activeOnFeedAt >= onlineSince,
    );
    const platforms = [
      ...new Set(
        u.fcmTokens
          .map((t) => (t.platform || "").trim().toLowerCase())
          .filter(Boolean),
      ),
    ];
    const activityStatus = deriveActivityStatus({
      tokenCount,
      lastSeenAt: u.lastSeenAt,
      onlineNow,
      now,
    });
    const { fcmTokens: _tokens, ...rest } = u;
    return {
      ...rest,
      appInstalled: tokenCount > 0,
      platforms,
      onlineNow,
      activityStatus,
    };
  });

  // KPI summary for App users (readers) — same filters except activity.
  let summary: {
    installed: number;
    online: number;
    active7d: number;
    notInstalled: number;
  } | null = null;
  if (sp.get("summary") === "1") {
    const base: Prisma.UserWhereInput = { kind: "READER" };
    const [installed, online, active7d, readers] = await Promise.all([
      prisma.user.count({ where: { ...base, fcmTokens: { some: {} } } }),
      prisma.user.count({
        where: { ...base, fcmTokens: { some: { activeOnFeedAt: { gte: onlineSince } } } },
      }),
      prisma.user.count({
        where: {
          ...base,
          fcmTokens: { some: {} },
          lastSeenAt: { gte: activeSince },
        },
      }),
      prisma.user.count({ where: base }),
    ]);
    summary = {
      installed,
      online,
      active7d,
      notInstalled: Math.max(0, readers - installed),
    };
  }

  return json({ items, total, page, limit, ...(summary ? { summary } : {}) });
});
