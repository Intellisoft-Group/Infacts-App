import type { Prisma, StoryStatus } from "@prisma/client";
import { prisma } from "./prisma";
import { ApiError } from "./http";
import { editionWordTotal, wordCount } from "./api";
import { fitCardEdition, MAX_CARD_GRAPHEMES, MAX_CARD_WORDS } from "./card-budget";
import { resolveNewsPlaceId } from "./locations";
import { publicMediaUrl } from "./media-url";
import { broadcastStoryPush, flushPendingStoryDigests, notifyUser } from "./notify";

/** Soft word ceiling (legacy); hard card fit is MAX_CARD_GRAPHEMES in card-budget. */
export const MAX_BODY_WORDS = MAX_CARD_WORDS;
/** Product languages (Sarvam ingest + Reader). Keep lean for API cost. */
export const LANGUAGES = ["en", "te", "hi"] as const;

export type EditionInput = { language: string; headline?: string; body?: string };

export function cleanEditions(input: unknown): { language: string; headline: string; body: string; wordCount: number }[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const out: { language: string; headline: string; body: string; wordCount: number }[] = [];
  for (const raw of input as EditionInput[]) {
    const language = String(raw?.language ?? "").toLowerCase();
    let headline = String(raw?.headline ?? "").trim();
    let body = String(raw?.body ?? "").trim();
    if (!language || !(LANGUAGES as readonly string[]).includes(language) || seen.has(language)) continue;
    if (!headline && !body) continue;
    if (!headline) throw new ApiError(`Headline required for ${language.toUpperCase()} edition`, 422);
    // Persist fitted text so DB matches Reader (hard grapheme cap).
    const fitted = fitCardEdition(headline, body, {
      maxWords: MAX_CARD_WORDS,
      maxGraphemes: MAX_CARD_GRAPHEMES,
      language,
    });
    headline = fitted.headline;
    body = fitted.body;
    const total = editionWordTotal(headline, body);
    if (total > MAX_BODY_WORDS) {
      throw new ApiError(
        `${language.toUpperCase()} headline+body is ${total} words after fit; max soft ceiling is ${MAX_BODY_WORDS}`,
        422,
        { field: "body", language, wordCount: total, headlineWords: wordCount(headline), bodyWords: wordCount(body) }
      );
    }
    seen.add(language);
    // Stored wordCount remains body-only for legacy desk displays.
    out.push({ language, headline, body, wordCount: wordCount(body) });
  }
  return out;
}

/**
 * Promote scheduled stories whose time has arrived (desk schedules + AUTO_RSS drip).
 * Sets go-live publishedAt, then afterPublish (push). Call from minute cron.
 * Atomic claim: only one concurrent caller wins each row.
 * Rate: PUBLISH_DUE_LIMIT (default 5) **per language** per run (~15/min max across en/te/hi).
 */
function publishDueLimit() {
  const n = Number(process.env.PUBLISH_DUE_LIMIT ?? 5);
  return Math.max(1, Math.min(30, Number.isFinite(n) ? Math.floor(n) : 5));
}

export async function publishDueStories() {
  const now = new Date();
  const limit = publishDueLimit();
  const perLang: Record<string, number> = {};
  let claimed = 0;

  for (const language of LANGUAGES) {
    const due = await prisma.story.findMany({
      where: {
        status: "SCHEDULED",
        scheduledAt: { lte: now },
        editions: { some: { language } },
      },
      orderBy: [{ scheduledAt: "asc" }, { id: "asc" }],
      take: limit,
      select: { id: true, scheduledAt: true },
    });
    let langClaimed = 0;
    for (const s of due) {
      const result = await prisma.story.updateMany({
        where: { id: s.id, status: "SCHEDULED", scheduledAt: { lte: now } },
        data: { status: "PUBLISHED", publishedAt: now, scheduledAt: s.scheduledAt ?? now },
      });
      // Skip if another lang bucket or worker already claimed this story.
      if (result.count !== 1) continue;
      claimed += 1;
      langClaimed += 1;
      await afterPublish(s.id).catch((e) => {
        console.error("[publish-due] afterPublish failed", s.id, e);
      });
    }
    if (langClaimed > 0) perLang[language] = langClaimed;
  }

  if (claimed > 0) {
    console.info(
      `[publish-due] claimed=${claimed} perLang=${JSON.stringify(perLang)} limitPerLang=${limit}`,
    );
    // Safety net for any leftover non-immediate digests before cron exits.
    await flushPendingStoryDigests().catch((e) => {
      console.error("[publish-due] flush digests failed", e);
    });
  }
  return claimed;
}

/** Reader broadcast push is for news cards only (NEWS / BREAKING). */
function isNewsCard(s: { kind: string; breaking: boolean }) {
  return s.breaking || s.kind === "NEWS" || s.kind === "BREAKING";
}

/** Atomically claim auto-push row (pending → sending). Returns false if another worker won. */
async function claimAutoPush(claimId: string, title: string, storyId: string): Promise<boolean> {
  const existing = await prisma.pushCampaign.findUnique({
    where: { id: claimId },
    select: { id: true, status: true },
  });
  if (existing?.status === "sent" || existing?.status === "sending") return false;
  if (!existing) {
    try {
      await prisma.pushCampaign.create({
        data: {
          id: claimId,
          title: title.slice(0, 120),
          body: "",
          storyId,
          status: "pending",
        },
      });
    } catch {
      // Race — other worker created the row.
    }
  }
  const won = await prisma.pushCampaign.updateMany({
    where: { id: claimId, status: "pending" },
    data: { status: "sending", title: title.slice(0, 120) },
  });
  return won.count === 1;
}

async function finishAutoPushClaim(
  claimId: string,
  storyId: string,
  campaignTitle: string,
  result: { attempted: number; success: number; skipped: boolean; languages: string[] },
) {
  console.info(
    `[fcm] afterPublish story=${storyId} langs=${result.languages.join(",") || "-"} ` +
      `attempted=${result.attempted} success=${result.success} skipped=${result.skipped}`,
  );
  if (result.skipped) {
    // No Admin SDK — keep pending so cron can retry once creds exist.
    console.warn(`[fcm] config missing — push not sent for story=${storyId}`);
    await prisma.pushCampaign.update({
      where: { id: claimId },
      data: { status: "pending" },
    }).catch(() => {});
    return;
  }
  if (result.success > 0) {
    await prisma.pushCampaign.update({
      where: { id: claimId },
      data: { status: "sent", sentAt: new Date(), title: campaignTitle.slice(0, 120) },
    });
    return;
  }
  // OAuth/HTTP failures or zero tokens — keep pending for retry.
  console.warn(
    `[fcm] no success story=${storyId} attempted=${result.attempted} — leaving campaign pending`,
  );
  await prisma.pushCampaign.update({
    where: { id: claimId },
    data: { status: "pending" },
  }).catch(() => {});
}

export async function afterPublish(storyId: string) {
  const s = await prisma.story.findUnique({
    where: { id: storyId },
    include: { editions: true, author: true, category: { select: { slug: true } } },
  });
  if (!s) return;

  // NEWS / BREAKING always fan out (ignore ingest pushOnPublish=false from review path).
  // VIDEO / POLL / SPONSORED never fan out to readers.
  if (s.editions.length > 0 && isNewsCard(s)) {
    if (s.pushOnPublish === false) {
      console.info(
        `[fcm] afterPublish forcing push for news card story=${s.id} (pushOnPublish was false)`,
      );
    }
    const primary =
      s.editions.find((x) => x.language === "en") ?? s.editions[0];
    const isBreaking = s.breaking || s.kind === "BREAKING";
    // Ingest drip uses digest + User.topics; desk/manual/breaking stay immediate headlines for everyone.
    const useDigest =
      !isBreaking && (s.origin === "AUTO_RSS" || !!s.ingestItemId);
    const campaignTitle = isBreaking
      ? `Breaking: ${primary.headline}`
      : primary.headline;
    // Deterministic claim id: unique PK so parallel afterPublish cannot double-send.
    const claimId = `auto-push-${s.id}`;
    if (await claimAutoPush(claimId, campaignTitle, s.id)) {
      try {
        const hero = publicMediaUrl(s.heroUrl);
        const result = await broadcastStoryPush({
          storyId: s.id,
          editions: s.editions.map((x) => ({
            language: x.language,
            headline: x.headline,
            body: x.body,
          })),
          breaking: isBreaking,
          immediate: !useDigest,
          kind: isBreaking ? "BREAKING" : "STORY",
          imageUrl: hero,
          categorySlug: s.category?.slug ?? null,
          data: { storyId: s.id, ...(hero ? { imageUrl: hero } : {}) },
        });
        if (useDigest && !result.skipped) {
          // Queued for digest; publish-due flushes before exit. Mark sent so we don't re-queue.
          console.info(
            `[fcm] afterPublish digest-queued story=${s.id} langs=${result.languages.join(",") || "-"}`,
          );
          await prisma.pushCampaign.update({
            where: { id: claimId },
            data: {
              status: "sent",
              sentAt: new Date(),
              title: campaignTitle.slice(0, 120),
            },
          });
        } else {
          await finishAutoPushClaim(claimId, s.id, campaignTitle, result);
        }
      } catch (e) {
        console.error("[fcm] afterPublish threw — reclaiming pending", storyId, e);
        await prisma.pushCampaign.update({
          where: { id: claimId },
          data: { status: "pending" },
        }).catch(() => {});
      }
    }
  }
  if (s.authorId && s.author?.kind === "CONTRIBUTOR") {
    const e = s.editions[0];
    await notifyUser(s.authorId, "DESK", "Your story is live", e?.headline ?? undefined, {
      storyId: s.id,
    });
  }
}

/** Re-run afterPublish for auto-push campaigns stuck in pending (failed FCM / no tokens). */
export async function retryPendingAutoPushes(limit = 5) {
  const n = Math.max(1, Math.min(20, Math.floor(limit)));
  // Crash mid-send left status=sending — reclaim after 5 minutes.
  const staleBefore = new Date(Date.now() - 5 * 60 * 1000);
  await prisma.pushCampaign.updateMany({
    where: {
      id: { startsWith: "auto-push-" },
      status: "sending",
      createdAt: { lt: staleBefore },
    },
    data: { status: "pending" },
  });
  const pending = await prisma.pushCampaign.findMany({
    where: { id: { startsWith: "auto-push-" }, status: "pending" },
    orderBy: { createdAt: "asc" },
    take: n,
    select: { id: true, storyId: true },
  });
  let retried = 0;
  for (const row of pending) {
    const storyId = row.storyId || row.id.replace(/^auto-push-/, "");
    if (!storyId) continue;
    await afterPublish(storyId).catch((e) => {
      console.error("[publish-due] retry pending push failed", storyId, e);
    });
    retried += 1;
  }
  return retried;
}

export type StoryWrite = {
  kind?: string;
  reach?: string;
  categoryId?: string | null;
  locationId?: string | null;
  heroUrl?: string | null;
  videoUrl?: string | null;
  sourceUrl?: string | null;
  breaking?: boolean;
  pushOnPublish?: boolean;
  scheduledAt?: string | null;
  curatedRank?: number | null;
  legalHold?: boolean;
};

export async function storyScalarData(b: StoryWrite): Promise<Prisma.StoryUncheckedUpdateInput> {
  const d: Prisma.StoryUncheckedUpdateInput = {};
  if (b.kind !== undefined) d.kind = b.kind as never;
  if (b.reach !== undefined) d.reach = b.reach as never;
  if (b.categoryId !== undefined) d.categoryId = b.categoryId || null;
  if (b.locationId !== undefined) {
    d.locationId = b.locationId ? await resolveNewsPlaceId(String(b.locationId)) : null;
  }
  if (b.heroUrl !== undefined) d.heroUrl = b.heroUrl || null;
  if (b.videoUrl !== undefined) d.videoUrl = b.videoUrl || null;
  if (b.sourceUrl !== undefined) d.sourceUrl = b.sourceUrl || null;
  if (b.breaking !== undefined) d.breaking = !!b.breaking;
  if (b.pushOnPublish !== undefined) d.pushOnPublish = !!b.pushOnPublish;
  if (b.curatedRank !== undefined) d.curatedRank = b.curatedRank === null ? null : Number(b.curatedRank);
  if (b.legalHold !== undefined) d.legalHold = !!b.legalHold;
  if (b.scheduledAt !== undefined) d.scheduledAt = b.scheduledAt ? new Date(b.scheduledAt) : null;
  return d;
}

export const STATUS_FLOW: Record<string, StoryStatus> = {
  draft: "DRAFT",
  review: "IN_REVIEW",
  schedule: "SCHEDULED",
  publish: "PUBLISHED",
  reject: "REJECTED",
  archive: "ARCHIVED",
};
