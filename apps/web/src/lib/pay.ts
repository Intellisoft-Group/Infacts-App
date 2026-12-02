import { prisma } from "./prisma";
import { getPayRules } from "./settings";

/** Monday 00:00 (IST-agnostic, UTC based) → next Monday. */
export function weekBounds(d = new Date()) {
  const start = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = (start.getUTCDay() + 6) % 7; // Monday = 0
  start.setUTCDate(start.getUTCDate() - day);
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 7);
  return { start, end };
}

export type ViewResult = { counted: boolean; reason?: string; viewCount?: number };

/**
 * Count a view when seconds >= viewMinSeconds, once per user (or device) and only
 * within countWindowDays of publish. Credits contributor authors only for signed-in views.
 */
export async function recordView(opts: {
  storyId: string;
  userId?: string | null;
  deviceId?: string | null;
  seconds: number;
}): Promise<ViewResult> {
  const { storyId, userId, deviceId } = opts;
  const seconds = Math.max(0, Math.floor(opts.seconds || 0));
  const rules = await getPayRules();

  const story = await prisma.story.findUnique({
    where: { id: storyId },
    include: { author: { select: { id: true, kind: true } } },
  });
  if (!story || story.status !== "PUBLISHED") return { counted: false, reason: "not_published" };

  if (userId) {
    const hist = await prisma.storyHistory.findFirst({ where: { userId, storyId } });
    if (hist) await prisma.storyHistory.update({ where: { id: hist.id }, data: { viewedAt: new Date() } });
    else await prisma.storyHistory.create({ data: { userId, storyId } });
  }

  if (seconds < rules.viewMinSeconds) {
    return { counted: false, reason: "too_short", viewCount: story.viewCount };
  }

  const published = story.publishedAt ?? story.createdAt;
  const windowMs = rules.countWindowDays * 86_400_000;
  if (Date.now() - published.getTime() > windowMs) {
    return { counted: false, reason: "outside_window", viewCount: story.viewCount };
  }

  if (story.authorId && userId === story.authorId) {
    return { counted: false, reason: "own_story", viewCount: story.viewCount };
  }

  // One qualifying view per actor (signed-in user or device) — any prior long-enough row blocks.
  const actorWhere = userId
    ? { storyId, userId }
    : deviceId
      ? { storyId, deviceId }
      : null;
  if (!actorWhere) return { counted: false, reason: "unauthorized", viewCount: story.viewCount };

  const prior = await prisma.storyView.findFirst({
    where: {
      ...actorWhere,
      OR: [{ counted: true }, { seconds: { gte: rules.viewMinSeconds } }],
    },
    select: { id: true },
  });
  if (prior) return { counted: false, reason: "already_counted", viewCount: story.viewCount };

  const payEligible = !!userId;
  await prisma.storyView.create({
    data: {
      storyId,
      userId: userId ?? null,
      deviceId: deviceId ?? null,
      seconds,
      // counted = included in public viewCount (once); pay is separate.
      counted: true,
    },
  });
  const updated = await prisma.story.update({
    where: { id: storyId },
    data: { viewCount: { increment: 1 } },
    select: { viewCount: true },
  });

  if (payEligible && story.authorId && story.author?.kind === "CONTRIBUTOR") {
    const perView = rules.perThousandViewsINR / 1000;
    const { start, end } = weekBounds();
    const existing = await prisma.earning.findFirst({
      where: { userId: story.authorId, storyId, periodStart: start, payoutBatchId: null },
    });
    if (existing) {
      await prisma.earning.update({
        where: { id: existing.id },
        data: { viewCount: { increment: 1 }, amountInr: { increment: perView } },
      });
    } else {
      await prisma.earning.create({
        data: {
          userId: story.authorId,
          storyId,
          viewCount: 1,
          amountInr: perView,
          periodStart: start,
          periodEnd: end,
        },
      });
    }
  }

  return {
    counted: true,
    reason: payEligible ? undefined : "metrics_only_sign_in_for_pay",
    viewCount: updated.viewCount,
  };
}
