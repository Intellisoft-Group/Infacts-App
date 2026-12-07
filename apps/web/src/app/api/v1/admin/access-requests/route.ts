import { json } from "@/lib/api";
import { ApiError, readBody, str, wrap } from "@/lib/http";
import { audit, getStaffFromRequest } from "@/lib/admin-guard";

export const dynamic = "force-dynamic";

/** Staff ask for temporary access to an area they cannot open. Recorded in the audit log. */
export const POST = wrap(async (req) => {
  const ctx = await getStaffFromRequest(req);
  if (!ctx) throw new ApiError("Unauthorized", 401);
  const b = await readBody(req);
  const area = str(b.area, 40);
  const reason = str(b.reason, 300);
  const duration = str(b.duration, 60);
  if (!area || !reason) throw new ApiError("area and reason required", 422);
  await audit(ctx, "access:request", area, undefined, { reason, duration: duration ?? null, role: ctx.roleName });
  return json({ ok: true }, 201);
});
