import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { wrap } from "@/lib/http";
import { requireStaff } from "@/lib/admin-guard";

export const dynamic = "force-dynamic";

export const GET = wrap(async (req) => {
  await requireStaff(req, "reporters", "view");
  const users = await prisma.user.findMany({
    where: { kind: "CONTRIBUTOR" },
    orderBy: { createdAt: "desc" },
    include: { location: { select: { name: true } }, payoutProfile: { select: { upiId: true } } },
  });
  const ids = users.map((u) => u.id);
  const [stories, earnings] = await Promise.all([
    prisma.story.groupBy({
      by: ["authorId"],
      where: { authorId: { in: ids } },
      _count: true,
      _sum: { viewCount: true },
    }),
    prisma.earning.groupBy({ by: ["userId"], where: { userId: { in: ids } }, _sum: { amountInr: true } }),
  ]);
  const sMap = new Map(stories.map((s) => [s.authorId, s]));
  const eMap = new Map(earnings.map((e) => [e.userId, e._sum.amountInr ?? 0]));
  return json({
    items: users.map((u) => ({
      id: u.id,
      name: u.name,
      phone: u.phone,
      contributorId: u.contributorId,
      onDuty: u.onDuty,
      location: u.location?.name ?? null,
      upiId: u.payoutProfile?.upiId ?? null,
      stories: sMap.get(u.id)?._count ?? 0,
      views: sMap.get(u.id)?._sum.viewCount ?? 0,
      earningsInr: Math.round((eMap.get(u.id) ?? 0) * 100) / 100,
      createdAt: u.createdAt,
    })),
  });
});
