import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { ApiError, currentUser, readBody, str, wrap } from "@/lib/http";
import { serializeStories, storyInclude } from "@/lib/serializers";
import { publishedWhere } from "@/lib/feed";

export const dynamic = "force-dynamic";

export const POST = wrap(async (req) => {
  const { assertPublicRateLimit } = await import("@/lib/public-rate-limit");
  await assertPublicRateLimit(req, "fact-check", 20, 60 * 60_000);
  const user = await currentUser(req);
  const b = await readBody(req);
  const claim = str(b.claim ?? b.claimText, 2000);
  const claimUrl = str(b.url ?? b.claimUrl, 500);
  const imageUrl = str(b.imageUrl, 500);
  if (!claim && !claimUrl && !imageUrl) throw new ApiError("claim required", 422);

  const row = await prisma.factCheckClaim.create({
    data: { userId: user?.id, claimText: claim, claimUrl, imageUrl, verdict: "CHECKING" },
  });

  // surface related coverage while desk reviews
  let related: Awaited<ReturnType<typeof serializeStories>> = [];
  if (claim) {
    const words = claim.split(/\s+/).filter((w) => w.length > 3).slice(0, 4);
    if (words.length) {
      const stories = await prisma.story.findMany({
        where: {
          ...publishedWhere(),
          editions: { some: { OR: words.map((w) => ({ headline: { contains: w, mode: "insensitive" as const } })) } },
        },
        take: 3,
        orderBy: { publishedAt: "desc" },
        include: storyInclude,
      });
      related = await serializeStories(stories, user?.id, user?.language);
    }
  }
  return json(
    {
      claim: {
        id: row.id,
        claimText: row.claimText,
        verdict: row.verdict,
        verdictNote: row.verdictNote,
        createdAt: row.createdAt,
      },
      verdict: row.verdict,
      related,
    },
    201
  );
});

export const GET = wrap(async (req) => {
  const user = await currentUser(req);
  if (!user) throw new ApiError("Unauthorized", 401);
  const rows = await prisma.factCheckClaim.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  return json({
    items: rows.map((r) => ({
      id: r.id,
      claimText: r.claimText,
      claimUrl: r.claimUrl,
      verdict: r.verdict,
      verdictNote: r.verdictNote,
      createdAt: r.createdAt,
    })),
  });
});
