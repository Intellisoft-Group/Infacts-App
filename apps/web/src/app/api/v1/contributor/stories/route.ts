import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { ApiError, readBody, str, wrap } from "@/lib/http";
import { requireContributor } from "@/lib/contributor";
import { serializeStories, storyInclude } from "@/lib/serializers";
import { cleanEditions } from "@/lib/stories";

export const dynamic = "force-dynamic";

export const GET = wrap(async (req) => {
  const user = await requireContributor(req);
  const status = str(new URL(req.url).searchParams.get("status") ?? undefined, 20)?.toUpperCase();
  const valid = ["DRAFT", "IN_REVIEW", "SCHEDULED", "PUBLISHED", "REJECTED", "ARCHIVED"];
  const rows = await prisma.story.findMany({
    where: { authorId: user.id, ...(status && valid.includes(status) ? { status: status as never } : {}) },
    orderBy: { createdAt: "desc" },
    take: 100,
    include: storyInclude,
  });
  const items = await serializeStories(rows, user.id, user.language);
  return json({
    items: items.map((s, i) => ({ ...s, rejectedReason: rows[i].rejectedReason })),
  });
});


/** Creates an IN_REVIEW story. Accepts {headline, body, language?} or {editions:[...]}. */
export const POST = wrap(async (req) => {
  const user = await requireContributor(req);
  const b = await readBody(req);
  const editions = Array.isArray(b.editions)
    ? cleanEditions(b.editions)
    : cleanEditions([
        { language: str(b.language, 5) ?? user.language ?? "en", headline: b.headline ?? b.title, body: b.body },
      ]);
  if (editions.length === 0) throw new ApiError("headline and body required", 422);
  if (!editions.some((e) => e.body)) throw new ApiError("body required", 422);

  const categoryId = str(b.categoryId, 60) ?? (b.category ? await categoryIdFromSlug(String(b.category)) : undefined);
  const story = await prisma.story.create({
    data: {
      kind: b.kind === "VIDEO" ? "VIDEO" : "NEWS",
      status: "IN_REVIEW",
      reach: ["LOCAL", "DISTRICT", "STATE", "NATIONAL"].includes(b.reach) ? b.reach : "LOCAL",
      categoryId: categoryId ?? null,
      locationId: str(b.locationId, 60) ?? user.locationId ?? null,
      authorId: user.id,
      sourceUrl: str(b.sourceUrl, 500),
      heroUrl: str(b.heroUrl, 500),
      videoUrl: str(b.videoUrl, 500),
      editions: { create: editions },
    },
    include: storyInclude,
  });
  if (b.taskId) {
    await prisma.task.updateMany({
      where: { id: String(b.taskId), claimedById: user.id, storyId: null },
      data: { storyId: story.id, status: "SUBMITTED" },
    });
  }
  const [s] = await serializeStories([story], user.id, user.language);
  return json({ story: s }, 201);
});

async function categoryIdFromSlug(slug: string) {
  const c = await prisma.category.findFirst({ where: { OR: [{ slug }, { id: slug }] } });
  return c?.id;
}
