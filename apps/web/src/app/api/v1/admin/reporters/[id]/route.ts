import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { ApiError, readBody, wrap, type IdCtx } from "@/lib/http";
import { audit, requireStaff } from "@/lib/admin-guard";

/** PATCH {action:'revoke'} demotes to reader; {onDuty:boolean} toggles duty. */
export const PATCH = wrap<IdCtx>(async (req, { params }) => {
  const ctx = await requireStaff(req, "reporters", "edit");
  const { id } = await params;
  const b = await readBody(req);
  const u = await prisma.user.findUnique({ where: { id } });
  if (!u || u.kind !== "CONTRIBUTOR") throw new ApiError("Reporter not found", 404);
  if (b.action === "revoke") {
    await prisma.user.update({ where: { id }, data: { kind: "READER", onDuty: false } });
  } else if (typeof b.onDuty === "boolean") {
    await prisma.user.update({ where: { id }, data: { onDuty: b.onDuty } });
  } else throw new ApiError("Nothing to update", 422);
  await audit(ctx, `reporter:${b.action ?? "duty"}`, "reporters", id);
  return json({ ok: true });
});
