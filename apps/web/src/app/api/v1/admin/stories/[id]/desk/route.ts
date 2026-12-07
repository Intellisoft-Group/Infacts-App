import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { ApiError, readBody, str, wrap, type IdCtx } from "@/lib/http";
import { requireStaff } from "@/lib/admin-guard";
import { notifyUser } from "@/lib/notify";

export const dynamic = "force-dynamic";

export const GET = wrap<IdCtx>(async (req, { params }) => {
  await requireStaff(req, "review", "view");
  const { id } = await params;
  const rows = await prisma.deskMessage.findMany({
    where: { storyId: id },
    orderBy: { createdAt: "asc" },
    include: { user: { select: { id: true, name: true } } },
  });
  return json({ items: rows });
});

export const POST = wrap<IdCtx>(async (req, { params }) => {
  const ctx = await requireStaff(req, "review", "edit");
  const { id } = await params;
  const b = await readBody(req);
  const body = str(b.body, 2000);
  if (!body) throw new ApiError("body required", 422);
  const story = await prisma.story.findUnique({ where: { id }, select: { authorId: true } });
  if (!story) throw new ApiError("Story not found", 404);
  const m = await prisma.deskMessage.create({
    data: { storyId: id, userId: ctx.userId, body, fromDesk: true },
    include: { user: { select: { id: true, name: true } } },
  });
  if (story.authorId && story.authorId !== ctx.userId) {
    await notifyUser(story.authorId, "DESK", "Message from the desk", body.slice(0, 120), { storyId: id }).catch(() => {});
  }
  return json({ message: m }, 201);
});
