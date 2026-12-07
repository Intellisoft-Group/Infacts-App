import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { ApiError, requireUser, wrap, type IdCtx } from "@/lib/http";

async function setSave(req: Request, id: string, on: boolean) {
  const user = await requireUser(req);
  const story = await prisma.story.findUnique({ where: { id }, select: { id: true, status: true } });
  if (!story || story.status !== "PUBLISHED") throw new ApiError("Story not found", 404);
  if (on) {
    await prisma.storySave.upsert({
      where: { storyId_userId: { storyId: id, userId: user.id } },
      update: {},
      create: { storyId: id, userId: user.id },
    });
  } else {
    await prisma.storySave.deleteMany({ where: { storyId: id, userId: user.id } });
  }
  const saveCount = await prisma.storySave.count({ where: { storyId: id } });
  await prisma.story.update({ where: { id }, data: { saveCount } });
  return json({ saved: on, saveCount });
}

export const POST = wrap<IdCtx>(async (req, { params }) => setSave(req, (await params).id, true));
export const DELETE = wrap<IdCtx>(async (req, { params }) => setSave(req, (await params).id, false));
