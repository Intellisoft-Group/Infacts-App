import { prisma } from "./prisma";
import { ApiError, type Body } from "./http";
import type { StaffContext } from "./admin-guard";
import { STATUS_FLOW, afterPublish, cleanEditions, storyScalarData } from "./stories";
import { resolveNewsPlaceId } from "./locations";
import { notifyUser } from "./notify";
import { assertLocationInScope } from "./staff-scope";

const MAX_BREAKING_PINNED = 8;
const MAX_CURATED_PINS = 5;

/**
 * Create or update a story from admin payload.
 * body: { editions?, kind?, reach?, categoryId?, locationId?, heroUrl?, sourceUrl?, videoUrl?,
 *         breaking?, pushOnPublish?, scheduledAt?, curatedRank?, legalHold?, action?, reason? }
 * action: draft | review | schedule | publish | reject | archive
 */
export async function applyStoryWrite(id: string | null, b: Body, ctx: StaffContext): Promise<string> {
  const editions = b.editions !== undefined ? cleanEditions(b.editions) : undefined;
  const action = typeof b.action === "string" ? b.action : undefined;
  if (action && !STATUS_FLOW[action]) throw new ApiError("Unknown action", 422);

  const existing = id
    ? await prisma.story.findUnique({
        where: { id },
        include: { editions: true, author: { select: { id: true, kind: true } } },
      })
    : null;
  if (id && !existing) throw new ApiError("Story not found", 404);

  if (existing?.legalHold && (action === "archive" || action === "reject")) {
    throw new ApiError("Story is under legal hold", 409);
  }
  if (existing?.legalHold && b.legalHold === undefined && editions) {
    throw new ApiError("Story is under legal hold; release the hold before editing", 409);
  }

  const nextLocationId =
    b.locationId !== undefined
      ? b.locationId
        ? await resolveNewsPlaceId(String(b.locationId))
        : null
      : existing?.locationId ?? null;
  if (b.locationId !== undefined || action === "publish" || action === "schedule" || action === "review") {
    await assertLocationInScope(ctx.districtScope, nextLocationId);
  }

  const scalar = await storyScalarData(b);
  if (b.locationId !== undefined) scalar.locationId = nextLocationId;
  const effectiveEditions = editions ?? existing?.editions ?? [];
  const effectiveReach = (scalar.reach as string | undefined) ?? existing?.reach ?? "LOCAL";
  if (action && ["review", "schedule", "publish"].includes(action)) {
    if (!effectiveEditions.some((e) => e.headline && e.body)) {
      throw new ApiError("At least one edition with headline and body is required", 422);
    }
    if (effectiveReach !== "NATIONAL" && !nextLocationId) {
      throw new ApiError("Pick a location for local, district, or state reach", 422);
    }
  }
  if (action === "schedule") {
    const when = b.scheduledAt ? new Date(b.scheduledAt) : existing?.scheduledAt;
    if (!when || Number.isNaN(when.getTime())) throw new ApiError("scheduledAt required", 422);
    if (when.getTime() < Date.now() - 60_000) throw new ApiError("scheduledAt must be in the future", 422);
    scalar.scheduledAt = when;
  }
  if (b.breaking === true && b.kind === undefined) scalar.kind = "BREAKING";

  const willBreak = b.breaking === true || (b.breaking === undefined && existing?.breaking);
  if (willBreak && (action === "publish" || existing?.status === "PUBLISHED" || b.breaking === true)) {
    const n = await prisma.story.count({
      where: { breaking: true, status: "PUBLISHED", ...(id ? { NOT: { id } } : {}) },
    });
    if (n >= MAX_BREAKING_PINNED) {
      throw new ApiError(`At most ${MAX_BREAKING_PINNED} published breaking stories at once. Unpin one first.`, 422);
    }
  }
  if (b.curatedRank !== undefined && b.curatedRank !== null) {
    const n = await prisma.story.count({
      where: { curatedRank: { not: null }, ...(id ? { NOT: { id } } : {}) },
    });
    if (n >= MAX_CURATED_PINS && existing?.curatedRank == null) {
      throw new ApiError(`At most ${MAX_CURATED_PINS} curated pins. Remove one before pinning.`, 422);
    }
  }

  const data: Record<string, unknown> = { ...scalar };
  let becamePublished = false;
  if (action) {
    data.status = STATUS_FLOW[action];
    if (action === "publish") {
      if (existing?.status !== "PUBLISHED") {
        data.publishedAt = new Date();
        becamePublished = true;
      }
      data.scheduledAt = null;
      data.rejectedReason = null;
    }
    if (action === "reject") {
      data.rejectedReason = typeof b.reason === "string" ? b.reason.trim().slice(0, 500) : null;
    }
  }

  const prevHero = existing?.heroUrl ?? null;
  const nextHero =
    b.heroUrl !== undefined ? (typeof b.heroUrl === "string" && b.heroUrl.trim() ? b.heroUrl.trim() : null) : prevHero;

  const storyId = await prisma.$transaction(async (tx) => {
    let sid = id;
    if (!sid) {
      const created = await tx.story.create({
        data: { ...(data as object), authorId: ctx.userId, status: (data.status as never) ?? "DRAFT" },
      });
      sid = created.id;
    } else if (Object.keys(data).length) {
      await tx.story.update({ where: { id: sid }, data: data as never });
    }
    if (editions) {
      const keep = editions.map((e) => e.language);
      await tx.storyEdition.deleteMany({ where: { storyId: sid, language: { notIn: keep } } });
      for (const e of editions) {
        await tx.storyEdition.upsert({
          where: { storyId_language: { storyId: sid, language: e.language } },
          update: { headline: e.headline, body: e.body, wordCount: e.wordCount },
          create: { storyId: sid, ...e },
        });
      }
    }
    return sid;
  });

  // Cover cleared or replaced — remove old Bunny/local objects linked to this story.
  if (id && prevHero && prevHero !== nextHero) {
    const { purgeStoryMedia } = await import("./media-cleanup");
    await purgeStoryMedia({ storyId, url: prevHero }).catch(() => {});
    // Also purge other story-linked heroes when cover was cleared entirely.
    if (!nextHero) {
      await purgeStoryMedia({ storyId }).catch(() => {});
    }
  }

  if (becamePublished) {
    await afterPublish(storyId).catch((e) => {
      console.error("[fcm] afterPublish failed (desk)", storyId, e);
    });
  }
  if (action === "reject" && existing?.authorId && existing.author?.kind === "CONTRIBUTOR") {
    await notifyUser(
      existing.authorId,
      "DESK",
      "Story needs changes",
      typeof b.reason === "string" ? b.reason : undefined,
      { storyId }
    ).catch(() => {});
  }
  return storyId;
}
