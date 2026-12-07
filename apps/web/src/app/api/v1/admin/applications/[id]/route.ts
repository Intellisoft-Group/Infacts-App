import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { ApiError, readBody, str, wrap, type IdCtx } from "@/lib/http";
import { audit, requireAnyStaff } from "@/lib/admin-guard";
import { newContributorId } from "@/lib/contributor";
import { notifyUser } from "@/lib/notify";

/** PATCH {action: 'approve' | 'reject', reason?} */
export const PATCH = wrap<IdCtx>(async (req, { params }) => {
  const ctx = await requireAnyStaff(req, ["reporters", "review"], "edit");
  const { id } = await params;
  const b = await readBody(req);
  const app = await prisma.contributorApplication.findUnique({ where: { id } });
  if (!app) throw new ApiError("Application not found", 404);

  if (b.action === "approve") {
    await prisma.$transaction(async (tx) => {
      await tx.contributorApplication.update({
        where: { id },
        data: { status: "APPROVED", reviewedBy: ctx.userId, rejectReason: null },
      });
      const u = await tx.user.findUniqueOrThrow({ where: { id: app.userId } });
      await tx.user.update({
        where: { id: u.id },
        data: {
          kind: u.kind === "STAFF" ? "STAFF" : "CONTRIBUTOR",
          contributorId: u.contributorId ?? newContributorId(),
          name: u.name ?? app.fullName,
          guest: false,
        },
      });
    });
    await notifyUser(app.userId, "SYSTEM", "You're a Infacts reporter!", "Your application was approved. Go on duty to start reporting.").catch(() => {});
  } else if (b.action === "reject") {
    const reason = str(b.reason, 500);
    if (!reason) throw new ApiError("reason required", 422);
    await prisma.contributorApplication.update({
      where: { id },
      data: { status: "REJECTED", reviewedBy: ctx.userId, rejectReason: reason },
    });
    await notifyUser(app.userId, "SYSTEM", "Application update", reason).catch(() => {});
  } else {
    throw new ApiError("action must be approve or reject", 422);
  }
  await audit(ctx, `application:${b.action}`, "reporters", id);
  const item = await prisma.contributorApplication.findUnique({
    where: { id },
    include: { user: { select: { id: true, name: true, phone: true, email: true } } },
  });
  return json({ item });
});
