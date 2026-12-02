import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { ApiError, currentUser, readBody, str, wrap, type IdCtx } from "@/lib/http";

export const POST = wrap<IdCtx>(async (req, { params }) => {
  const { assertPublicRateLimit } = await import("@/lib/public-rate-limit");
  await assertPublicRateLimit(req, "story-report", 15, 60 * 60_000);
  const { id } = await params;
  const user = await currentUser(req);
  const b = await readBody(req);
  const reason = str(b.reason, 200);
  if (!reason) throw new ApiError("reason required", 422);
  const story = await prisma.story.findUnique({ where: { id }, select: { id: true } });
  if (!story) throw new ApiError("Story not found", 404);
  const report = await prisma.storyReport.create({
    data: { storyId: id, userId: user?.id, reason, details: str(b.details, 2000) },
  });
  return json({ ok: true, id: report.id }, 201);
});
