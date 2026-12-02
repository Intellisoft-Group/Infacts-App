import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { ApiError, readBody, str, wrap, type IdCtx } from "@/lib/http";
import { requireContributor } from "@/lib/contributor";

export const dynamic = "force-dynamic";

async function ownStory(userId: string, id: string) {
  const s = await prisma.story.findUnique({
    where: { id },
    select: { id: true, authorId: true, status: true, rejectedReason: true },
  });
  // Contributor API is author-only; desk staff must use /api/v1/admin/stories/.../desk
  if (!s || s.authorId !== userId) throw new ApiError("Story not found", 404);
  return s;
}

function ser(m: { id: string; body: string; fromDesk: boolean; createdAt: Date; user: { id: string; name: string | null } }) {
  return { id: m.id, body: m.body, fromDesk: m.fromDesk, createdAt: m.createdAt, user: { id: m.user.id, name: m.user.name } };
}

export const GET = wrap<IdCtx>(async (req, { params }) => {
  const user = await requireContributor(req);
  const { id } = await params;
  const story = await ownStory(user.id, id);
  const rows = await prisma.deskMessage.findMany({
    where: { storyId: id },
    orderBy: { createdAt: "asc" },
    include: { user: { select: { id: true, name: true } } },
  });
  return json({ status: story.status, rejectedReason: story.rejectedReason, items: rows.map(ser) });
});

export const POST = wrap<IdCtx>(async (req, { params }) => {
  const user = await requireContributor(req);
  const { id } = await params;
  await ownStory(user.id, id);
  const b = await readBody(req);
  const body = str(b.body ?? b.message, 2000);
  if (!body) throw new ApiError("body required", 422);
  const m = await prisma.deskMessage.create({
    data: { storyId: id, userId: user.id, body, fromDesk: false },
    include: { user: { select: { id: true, name: true } } },
  });
  return json({ message: ser(m) }, 201);
});
