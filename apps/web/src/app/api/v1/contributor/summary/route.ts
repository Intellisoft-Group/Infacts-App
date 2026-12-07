import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { wrap } from "@/lib/http";
import { requireContributor } from "@/lib/contributor";
import { getPayRules } from "@/lib/settings";

export const dynamic = "force-dynamic";

export const GET = wrap(async (req) => {
  const user = await requireContributor(req);
  const isStaff = user.kind === "STAFF";
  const [byStatus, views, pending, paid, openTasks, myTasks, rules] = await Promise.all([
    prisma.story.groupBy({ by: ["status"], where: { authorId: user.id }, _count: true }),
    prisma.story.aggregate({ where: { authorId: user.id }, _sum: { viewCount: true, likeCount: true } }),
    isStaff
      ? Promise.resolve({ _sum: { amountInr: 0 } })
      : prisma.earning.aggregate({
          where: { userId: user.id, OR: [{ payoutBatchId: null }, { payoutBatch: { status: { not: "PAID" } } }] },
          _sum: { amountInr: true },
        }),
    isStaff
      ? Promise.resolve({ _sum: { amountInr: 0 } })
      : prisma.earning.aggregate({
          where: { userId: user.id, payoutBatch: { status: "PAID" } },
          _sum: { amountInr: true },
        }),
    prisma.task.count({ where: { status: "OPEN" } }),
    prisma.task.count({ where: { claimedById: user.id, status: { in: ["CLAIMED", "SUBMITTED"] } } }),
    getPayRules(),
  ]);
  const counts = Object.fromEntries(byStatus.map((r) => [r.status, r._count]));
  return json({
    onDuty: user.onDuty,
    contributorId: user.contributorId,
    stories: {
      total: byStatus.reduce((a, r) => a + r._count, 0),
      published: counts.PUBLISHED ?? 0,
      inReview: counts.IN_REVIEW ?? 0,
      rejected: counts.REJECTED ?? 0,
      byStatus: counts,
    },
    views: views._sum.viewCount ?? 0,
    likes: views._sum.likeCount ?? 0,
    earnings: {
      mode: isStaff ? "salary" : "views",
      pendingInr: isStaff ? 0 : Math.round((pending._sum.amountInr ?? 0) * 100) / 100,
      paidInr: isStaff ? 0 : Math.round((paid._sum.amountInr ?? 0) * 100) / 100,
      perThousandViewsINR: rules.perThousandViewsINR,
      minPayoutINR: rules.minPayoutINR,
    },
    tasks: { open: openTasks, mine: myTasks },
  });
});
