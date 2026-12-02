import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { ApiError, readBody, wrap } from "@/lib/http";
import { audit, requireStaff } from "@/lib/admin-guard";
import { getPayRules } from "@/lib/settings";
import { pendingByUser } from "@/lib/admin-data";
import { weekBounds } from "@/lib/pay";

export const dynamic = "force-dynamic";

export const GET = wrap(async (req) => {
  await requireStaff(req, "payouts", "view");
  const [batches, pending, rules] = await Promise.all([
    prisma.payoutBatch.findMany({
      orderBy: { createdAt: "desc" },
      take: 50,
      include: { _count: { select: { earnings: true } } },
    }),
    pendingByUser(),
    getPayRules(),
  ]);
  return json({ batches, pending, rules });
});

/** POST {action:'generate'} → bundles eligible unbatched earnings into a PENDING batch. */
export const POST = wrap(async (req) => {
  const ctx = await requireStaff(req, "payouts", "edit");
  const b = await readBody(req);
  if (b.action !== "generate") throw new ApiError("action must be generate", 422);
  const pending = (await pendingByUser()).filter((p) => p.eligible);
  if (pending.length === 0) throw new ApiError("No eligible earnings (min payout + UPI ID required)", 409);
  const userIds = pending.map((p) => p.userId);
  const total = pending.reduce((a, p) => a + p.amountInr, 0);
  const batch = await prisma.$transaction(async (tx) => {
    const created = await tx.payoutBatch.create({
      data: {
        status: "PENDING",
        totalInr: Math.round(total * 100) / 100,
        weekOf: weekBounds().start,
        notes: `${pending.length} reporters`,
      },
    });
    await tx.earning.updateMany({
      where: { payoutBatchId: null, userId: { in: userIds } },
      data: { payoutBatchId: created.id },
    });
    return created;
  });
  await audit(ctx, "payout:generate", "payouts", batch.id, { total });
  return json({ batch }, 201);
});
