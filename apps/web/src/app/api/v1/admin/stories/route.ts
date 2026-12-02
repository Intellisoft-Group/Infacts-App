import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { ApiError, int, readBody, str, wrap } from "@/lib/http";
import { audit, requireStaff } from "@/lib/admin-guard";
import { serializeStory, storyInclude } from "@/lib/serializers";
import { publishDueStories } from "@/lib/stories";
import { applyStoryWrite } from "@/lib/story-write";
import { storyWhereForScope } from "@/lib/staff-scope";

export const dynamic = "force-dynamic";

export const GET = wrap(async (req) => {
  const ctx = await requireStaff(req, "posts", "view");
  await publishDueStories();
  const sp = new URL(req.url).searchParams;
  const page = int(sp.get("page"), 1, 1, 100000);
  const limit = int(sp.get("limit"), 25, 1, 200);
  const where: Prisma.StoryWhereInput = {};
  const scopeWhere = await storyWhereForScope(ctx.districtScope);
  if (scopeWhere) where.AND = [scopeWhere];
  const status = str(sp.get("status") ?? undefined, 20);
  if (status) where.status = status as never;
  const kind = str(sp.get("kind") ?? undefined, 20);
  if (kind) where.kind = kind as never;
  const categoryId = str(sp.get("category") ?? undefined, 60);
  if (categoryId) where.categoryId = categoryId;
  if (sp.get("breaking") === "1") where.breaking = true;
  if (sp.get("legalHold") === "1") where.legalHold = true;
  const q = str(sp.get("q") ?? undefined, 100);
  if (q) {
    where.editions = {
      some: { OR: [{ headline: { contains: q, mode: "insensitive" } }, { body: { contains: q, mode: "insensitive" } }] },
    };
  }
  const [rows, total] = await Promise.all([
    prisma.story.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
      include: storyInclude,
    }),
    prisma.story.count({ where }),
  ]);
  return json({
    items: rows.map((s) => ({ ...serializeStory(s), legalHold: s.legalHold, curatedRank: s.curatedRank, rejectedReason: s.rejectedReason })),
    total,
    page,
    limit,
  });
});

export const POST = wrap(async (req) => {
  const ctx = await requireStaff(req, "editor", "edit");
  const b = await readBody(req);
  if (!Array.isArray(b.editions)) throw new ApiError("editions required", 422);
  const id = await applyStoryWrite(null, b, ctx);
  await audit(ctx, `story:${b.action ?? "create"}`, "editor", id);
  const story = await prisma.story.findUnique({ where: { id }, include: storyInclude });
  return json({ story: story ? serializeStory(story) : null, id }, 201);
});
