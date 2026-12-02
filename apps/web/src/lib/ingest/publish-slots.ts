import { prisma } from "../prisma";

/**
 * Legacy gap helper (digest soft throttle in notify).
 * New AUTO_RSS stories use scheduledAt=now; rate = PUBLISH_DUE_LIMIT / minute.
 */
export function autoPublishGapSec() {
  const sec = Number(process.env.AUTO_PUBLISH_GAP_SEC ?? 12);
  return Math.max(12, Number.isFinite(sec) ? sec : 12);
}

function gapMs() {
  return autoPublishGapSec() * 1000;
}

/**
 * @deprecated Prefer scheduledAt=now + PUBLISH_DUE_LIMIT. Kept for ad-hoc tooling.
 */
export async function nextAutoPublishSlot(now = new Date()): Promise<Date> {
  const gap = gapMs();
  const t = now.getTime();

  const [maxScheduled, maxPublished] = await Promise.all([
    prisma.story.aggregate({
      where: {
        origin: "AUTO_RSS",
        status: "SCHEDULED",
        scheduledAt: { not: null },
      },
      _max: { scheduledAt: true },
    }),
    prisma.story.aggregate({
      where: {
        origin: "AUTO_RSS",
        status: "PUBLISHED",
        publishedAt: { gte: new Date(t - gap) },
      },
      _max: { publishedAt: true },
    }),
  ]);

  const last = Math.max(
    maxScheduled._max.scheduledAt?.getTime() ?? 0,
    maxPublished._max.publishedAt?.getTime() ?? 0
  );

  if (!last) return now;
  return new Date(Math.max(t, last + gap));
}
