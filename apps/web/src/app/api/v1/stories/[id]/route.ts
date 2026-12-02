import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { ApiError, currentUser, wrap, type IdCtx } from "@/lib/http";
import { serializeStories, storyInclude } from "@/lib/serializers";
import { publishDueStories } from "@/lib/stories";

export const dynamic = "force-dynamic";

export const GET = wrap<IdCtx>(async (req, { params }) => {
  const { id } = await params;
  await publishDueStories();
  const user = await currentUser(req);
  const story = await prisma.story.findUnique({ where: { id }, include: storyInclude });
  if (!story) throw new ApiError("Story not found", 404);
  const isAuthor = !!user && story.authorId === user.id;
  const isStaff = user?.kind === "STAFF";
  if ((story.status !== "PUBLISHED" || story.legalHold) && !isAuthor && !isStaff) {
    throw new ApiError("Story not found", 404);
  }
  const lang = user?.language;
  const [s] = await serializeStories([story], user?.id, lang);
  const timeline = await prisma.storyTimelineEvent.findMany({
    where: { storyId: id },
    orderBy: [{ sortOrder: "asc" }, { occurredAt: "asc" }],
  });
  const related = await prisma.story.findMany({
    where: {
      status: "PUBLISHED",
      legalHold: false,
      id: { not: id },
      categoryId: story.categoryId ?? undefined,
    },
    orderBy: { publishedAt: "desc" },
    take: 4,
    include: storyInclude,
  });
  return json({ story: s, timeline, related: await serializeStories(related, user?.id, lang) });
});
