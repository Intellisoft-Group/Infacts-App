import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { wrap } from "@/lib/http";
import { requireContributor } from "@/lib/contributor";
import { bestEdition } from "@/lib/serializers";
import { getPayRules } from "@/lib/settings";

export const dynamic = "force-dynamic";

export const GET = wrap(async (req) => {
  const user = await requireContributor(req);
  const [rows, rules] = await Promise.all([
    prisma.earning.findMany({
      where: { userId: user.id },
      orderBy: { periodEnd: "desc" },
      take: 200,
      include: {
        story: { include: { editions: true } },
        payoutBatch: { select: { id: true, status: true, paidAt: true } },
      },
    }),
    getPayRules(),
  ]);
  const total = rows.reduce((a, r) => a + r.amountInr, 0);
  const paid = rows.filter((r) => r.payoutBatch?.status === "PAID").reduce((a, r) => a + r.amountInr, 0);
  return json({
    items: rows.map((r) => ({
      id: r.id,
      storyId: r.storyId,
      headline: bestEdition(r.story)?.headline ?? "",
      viewCount: r.viewCount,
      amountInr: Math.round(r.amountInr * 100) / 100,
      periodStart: r.periodStart,
      periodEnd: r.periodEnd,
      status: r.payoutBatch?.status ?? "ACCRUING",
      paidAt: r.payoutBatch?.paidAt ?? null,
    })),
    totalInr: Math.round(total * 100) / 100,
    paidInr: Math.round(paid * 100) / 100,
    pendingInr: Math.round((total - paid) * 100) / 100,
    rules,
  });
});
