import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { ApiError, wrap, type IdCtx } from "@/lib/http";
import { assertPublicRateLimit } from "@/lib/public-rate-limit";

/** POST = record one share (copy / native share sheet). */
export const POST = wrap<IdCtx>(async (req, { params }) => {
  // Cap metric inflation: per-IP overall + per story+IP.
  await assertPublicRateLimit(req, "story-share", 40, 60_000);
  const id = (await params).id;
  await assertPublicRateLimit(req, `story-share:${id}`, 8, 60_000);

  const story = await prisma.story.findUnique({ where: { id }, select: { id: true, status: true } });
  if (!story || story.status !== "PUBLISHED") throw new ApiError("Story not found", 404);
  const updated = await prisma.story.update({
    where: { id },
    data: { shareCount: { increment: 1 } },
    select: { shareCount: true },
  });
  return json({ shareCount: updated.shareCount });
});
