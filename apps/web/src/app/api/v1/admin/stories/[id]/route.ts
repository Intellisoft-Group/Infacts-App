import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { ApiError, readBody, wrap, type IdCtx } from "@/lib/http";
import { audit, requireAnyStaff } from "@/lib/admin-guard";
import { serializeStory, storyInclude } from "@/lib/serializers";
import { applyStoryWrite } from "@/lib/story-write";
import { deleteObject } from "@/lib/media-storage";

export const dynamic = "force-dynamic";

const READ = ["posts", "editor", "review", "legal", "curation", "breaking"] as const;
const WRITE = ["editor", "review", "legal", "curation", "breaking"] as const;

export const GET = wrap<IdCtx>(async (req, { params }) => {
  await requireAnyStaff(req, [...READ], "view");
  const { id } = await params;
  const s = await prisma.story.findUnique({ where: { id }, include: storyInclude });
  if (!s) throw new ApiError("Story not found", 404);
  return json({
    story: {
      ...serializeStory(s),
      pushOnPublish: s.pushOnPublish,
      legalHold: s.legalHold,
      curatedRank: s.curatedRank,
      rejectedReason: s.rejectedReason,
      categoryId: s.categoryId,
      locationId: s.locationId,
    },
  });
});

export const PATCH = wrap<IdCtx>(async (req, { params }) => {
  const ctx = await requireAnyStaff(req, [...WRITE], "edit");
  const { id } = await params;
  const b = await readBody(req);
  await applyStoryWrite(id, b, ctx);
  await audit(ctx, `story:${b.action ?? "update"}`, "editor", id);
  const s = await prisma.story.findUnique({ where: { id }, include: storyInclude });
  return json({ story: s ? serializeStory(s) : null });
});

/**
 * Soft-delete (default): set ARCHIVED.
 * Hard-delete (?hard=1): permanently remove DRAFT or ARCHIVED stories only.
 */
export const DELETE = wrap<IdCtx>(async (req, { params }) => {
  const ctx = await requireAnyStaff(req, ["editor", "review"], "edit");
  const { id } = await params;
  const s = await prisma.story.findUnique({
    where: { id },
    include: { media: { select: { id: true, objectKey: true } } },
  });
  if (!s) throw new ApiError("Story not found", 404);
  if (s.legalHold) throw new ApiError("Story is under legal hold", 409);

  const hard = new URL(req.url).searchParams.get("hard") === "1";
  if (hard) {
    if (s.status !== "DRAFT" && s.status !== "ARCHIVED") {
      throw new ApiError("Archive the article first, then delete permanently", 409);
    }
    for (const m of s.media) {
      await deleteObject(m.objectKey);
    }
    await prisma.$transaction(async (tx) => {
      await tx.mediaAsset.deleteMany({ where: { storyId: id } });
      await tx.task.updateMany({ where: { storyId: id }, data: { storyId: null } });
      await tx.story.delete({ where: { id } });
    });
    await audit(ctx, "story:hard-delete", "editor", id);
    return json({ ok: true, hard: true });
  }

  await prisma.story.update({ where: { id }, data: { status: "ARCHIVED" } });
  await audit(ctx, "story:delete", "editor", id);
  return json({ ok: true, hard: false });
});
