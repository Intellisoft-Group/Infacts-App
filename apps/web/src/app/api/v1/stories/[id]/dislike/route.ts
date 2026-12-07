import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { ApiError, requireUser, wrap, type IdCtx } from "@/lib/http";

async function refreshCounts(storyId: string) {
  const [likeCount, dislikeCount] = await Promise.all([
    prisma.storyLike.count({ where: { storyId, kind: "LIKE" } }),
    prisma.storyLike.count({ where: { storyId, kind: "DISLIKE" } }),
  ]);
  await prisma.story.update({ where: { id: storyId }, data: { likeCount, dislikeCount } });
  return { likeCount, dislikeCount };
}

/** POST = set DISLIKE (clears like). DELETE = clear reaction. */
async function setDislike(req: Request, id: string, on: boolean) {
  const user = await requireUser(req);
  const story = await prisma.story.findUnique({ where: { id }, select: { id: true, status: true } });
  if (!story || story.status !== "PUBLISHED") throw new ApiError("Story not found", 404);
  if (on) {
    await prisma.storyLike.upsert({
      where: { storyId_userId: { storyId: id, userId: user.id } },
      update: { kind: "DISLIKE" },
      create: { storyId: id, userId: user.id, kind: "DISLIKE" },
    });
  } else {
    await prisma.storyLike.deleteMany({ where: { storyId: id, userId: user.id } });
  }
  const counts = await refreshCounts(id);
  return json({ liked: false, disliked: on, ...counts });
}

export const POST = wrap<IdCtx>(async (req, { params }) => setDislike(req, (await params).id, true));
export const DELETE = wrap<IdCtx>(async (req, { params }) => setDislike(req, (await params).id, false));
