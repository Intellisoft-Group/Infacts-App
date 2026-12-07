import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { requireUser, wrap } from "@/lib/http";
import { serializeStories, storyInclude } from "@/lib/serializers";

export const dynamic = "force-dynamic";

export const GET = wrap(async (req) => {
  const user = await requireUser(req);
  const rows = await prisma.storyLike.findMany({
    where: { userId: user.id, kind: "LIKE", story: { status: "PUBLISHED" } },
    orderBy: { createdAt: "desc" },
    take: 100,
    include: { story: { include: storyInclude } },
  });
  return json({ items: await serializeStories(rows.map((r) => r.story), user.id, user.language) });
});
