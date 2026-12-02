import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { ApiError, int, readBody, requireUser, str, wrap, type IdCtx } from "@/lib/http";

export const GET = wrap<IdCtx>(async (req, { params }) => {
  const id = (await params).id;
  const story = await prisma.story.findUnique({ where: { id }, select: { id: true, status: true } });
  if (!story || story.status !== "PUBLISHED") throw new ApiError("Story not found", 404);
  const sp = new URL(req.url).searchParams;
  const take = Math.min(50, Math.max(1, int(sp.get("limit"), 30, 1, 50) || 30));
  const rows = await prisma.storyComment.findMany({
    where: { storyId: id, hidden: false },
    orderBy: { createdAt: "asc" },
    take,
    include: { user: { select: { id: true, name: true, phone: true, avatarUrl: true } } },
  });
  return json({
    items: rows.map((r) => ({
      id: r.id,
      body: r.body,
      createdAt: r.createdAt,
      author: {
        id: r.user.id,
        name: r.user.name || (r.user.phone ? `Reader ${r.user.phone.slice(-4)}` : "Reader"),
        avatarUrl: r.user.avatarUrl,
      },
    })),
  });
});

export const POST = wrap<IdCtx>(async (req, { params }) => {
  const user = await requireUser(req);
  if (user.guest) throw new ApiError("Sign in to comment", 401);
  const { assertActorRateLimit, assertPublicRateLimit } = await import("@/lib/public-rate-limit");
  // Per signed-in user + light IP cap against shared-NAT abuse.
  await assertActorRateLimit(user.id, "comment", 8, 10 * 60_000);
  await assertPublicRateLimit(req, "comment-ip", 30, 10 * 60_000);
  const id = (await params).id;
  const story = await prisma.story.findUnique({ where: { id }, select: { id: true, status: true } });
  if (!story || story.status !== "PUBLISHED") throw new ApiError("Story not found", 404);
  const b = await readBody(req);
  const body = str(b.body ?? b.text, 500)?.trim();
  if (!body || body.length < 1) throw new ApiError("Comment required", 422);
  const row = await prisma.storyComment.create({
    data: { storyId: id, userId: user.id, body },
    include: { user: { select: { id: true, name: true, phone: true, avatarUrl: true } } },
  });
  const commentCount = await prisma.storyComment.count({ where: { storyId: id, hidden: false } });
  await prisma.story.update({ where: { id }, data: { commentCount } });
  return json(
    {
      comment: {
        id: row.id,
        body: row.body,
        createdAt: row.createdAt,
        author: {
          id: row.user.id,
          name: row.user.name || (row.user.phone ? `Reader ${row.user.phone.slice(-4)}` : "Reader"),
          avatarUrl: row.user.avatarUrl,
        },
      },
      commentCount,
    },
    201
  );
});
