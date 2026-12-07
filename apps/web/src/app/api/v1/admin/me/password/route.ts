import { prisma } from "@/lib/prisma";
import { getAdminSessionId, hashPassword, revokeRefreshTokensForUser, verifyPassword } from "@/lib/auth";
import { json } from "@/lib/api";
import { ApiError, readBody, str, wrap } from "@/lib/http";
import { audit, getStaffFromRequest } from "@/lib/admin-guard";
import { revokeAllAdminSessions } from "@/lib/admin-sessions";

/** POST {name?, avatarUrl?, current, next} — update own profile and/or password. */
export const POST = wrap(async (req) => {
  const ctx = await getStaffFromRequest(req);
  if (!ctx) throw new ApiError("Unauthorized", 401);
  const b = await readBody(req);
  if (b.name !== undefined) {
    await prisma.user.update({ where: { id: ctx.userId }, data: { name: str(b.name, 80) ?? null } });
  }
  if (b.avatarUrl !== undefined) {
    await prisma.user.update({ where: { id: ctx.userId }, data: { avatarUrl: str(b.avatarUrl, 500) ?? null } });
  }
  if (b.next) {
    const staff = await prisma.staff.findUniqueOrThrow({ where: { id: ctx.staffId } });
    if (!b.current || !(await verifyPassword(String(b.current), staff.passwordHash))) {
      throw new ApiError("Current password is incorrect", 403);
    }
    if (String(b.next).length < 8) throw new ApiError("New password must be at least 8 characters", 422);
    await prisma.staff.update({ where: { id: staff.id }, data: { passwordHash: await hashPassword(String(b.next)) } });
    const keep = await getAdminSessionId();
    await revokeAllAdminSessions(ctx.userId, keep ?? undefined);
    await revokeRefreshTokensForUser(ctx.userId);
    await audit(ctx, "account:password", "account");
  }
  return json({ ok: true });
});
