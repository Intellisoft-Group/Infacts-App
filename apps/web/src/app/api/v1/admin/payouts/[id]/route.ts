import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { ApiError, readBody, str, wrap, type IdCtx } from "@/lib/http";
import { audit, requireStaff } from "@/lib/admin-guard";
import { notifyUser } from "@/lib/notify";

/** PATCH {status: PROCESSING|PAID|FAILED, notes?} */
export const PATCH = wrap<IdCtx>(async (req, { params }) => {
  const ctx = await requireStaff(req, "payouts", "edit");
  const { id } = await params;
  const b = await readBody(req);
  const status = String(b.status ?? "");
  if (!["PROCESSING", "PAID", "FAILED"].includes(status)) throw new ApiError("Invalid status", 422);
  const batch = await prisma.payoutBatch.findUnique({ where: { id }, include: { earnings: true } });
  if (!batch) throw new ApiError("Batch not found", 404);
  if (batch.status === "PAID") throw new ApiError("Batch already paid", 409);

  await prisma.payoutBatch.update({
    where: { id },
    data: {
      status: status as never,
      paidAt: status === "PAID" ? new Date() : null,
      notes: str(b.notes, 500) ?? batch.notes,
    },
  });
  if (status === "FAILED") {
    // release earnings back into the pool for the next batch
    await prisma.earning.updateMany({ where: { payoutBatchId: id }, data: { payoutBatchId: null } });
  }
  if (status === "PAID") {
    const totals = new Map<string, number>();
    batch.earnings.forEach((e) => totals.set(e.userId, (totals.get(e.userId) ?? 0) + e.amountInr));
    for (const [userId, amt] of totals) {
      await notifyUser(userId, "PAYOUT", "Payout sent", `₹${amt.toFixed(2)} has been paid to your UPI.`, { batchId: id }).catch(() => {});
    }
  }
  await audit(ctx, `payout:${status.toLowerCase()}`, "payouts", id);
  return json({ ok: true });
});
