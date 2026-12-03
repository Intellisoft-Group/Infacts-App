import { prisma } from "../prisma";

/** Seconds between AUTO_RSS go-live slots per language (default 12). */
export function autoPublishGapSec() {
  const sec = Number(process.env.AUTO_PUBLISH_GAP_SEC ?? 12);
  return Number.isFinite(sec) && sec > 0 ? Math.floor(sec) : 12;
}

/**
 * Next SCHEDULED time for AUTO_RSS in this language — spreads continuous updates
 * instead of making every processed story immediately due.
 */
export async function allocateNextAutoSlot(language: string): Promise<Date> {
  const gapMs = autoPublishGapSec() * 1000;
  const now = Date.now();
  const lang = (language || "en").toLowerCase();

  const last = await prisma.story.findFirst({
    where: {
      origin: "AUTO_RSS",
      editions: { some: { language: lang } },
      OR: [{ status: "SCHEDULED", scheduledAt: { not: null } }, { status: "PUBLISHED", publishedAt: { not: null } }],
    },
    orderBy: [{ scheduledAt: "desc" }, { publishedAt: "desc" }],
    select: { scheduledAt: true, publishedAt: true },
  });

  const lastMs = Math.max(
    last?.scheduledAt?.getTime() ?? 0,
    last?.publishedAt?.getTime() ?? 0,
    now,
  );
  const next = lastMs <= now ? now + gapMs : lastMs + gapMs;
  return new Date(next);
}
