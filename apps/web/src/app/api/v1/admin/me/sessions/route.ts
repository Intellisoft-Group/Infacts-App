import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { ApiError, readBody, str, wrap } from "@/lib/http";
import { audit, getStaffFromRequest } from "@/lib/admin-guard";
import { getAdminSessionId, revokeRefreshTokensForUser } from "@/lib/auth";
import { MAX_ADMIN_SESSIONS, revokeAdminSession, revokeAllAdminSessions } from "@/lib/admin-sessions";

export const dynamic = "force-dynamic";

/** GET — active admin console sessions for this staff user. */
export const GET = wrap(async (req) => {
  const ctx = await getStaffFromRequest(req);
  if (!ctx) throw new ApiError("Unauthorized", 401);
  const now = new Date();
  await prisma.adminSession.deleteMany({ where: { userId: ctx.userId, expiresAt: { lte: now } } });
  const currentId = await getAdminSessionId();
  const rows = await prisma.adminSession.findMany({
    where: { userId: ctx.userId, expiresAt: { gt: now } },
    orderBy: { createdAt: "desc" },
  });
  return json({
    max: MAX_ADMIN_SESSIONS,
    currentId,
    items: rows.map((s) => ({
      id: s.id,
      userAgent: s.userAgent,
      ip: s.ip,
      createdAt: s.createdAt,
      expiresAt: s.expiresAt,
      current: s.id === currentId,
    })),
  });
});

/** POST {id?} — revoke one admin session, or all others when no id is given. */
export const POST = wrap(async (req) => {
  const ctx = await getStaffFromRequest(req);
  if (!ctx) throw new ApiError("Unauthorized", 401);
  const b = await readBody(req);
  const id = str(b.id, 60);
  const currentId = await getAdminSessionId();

  if (id) {
    if (id === currentId) throw new ApiError("Use Sign out to end this device session", 422);
    await revokeAdminSession(id, ctx.userId);
    await audit(ctx, "account:session-revoke", "account", id);
    return json({ ok: true, revoked: 1 });
  }

  await revokeAllAdminSessions(ctx.userId, currentId ?? undefined);
  // Desk login no longer mints refresh; wipe any legacy refresh rows on bulk revoke.
  await revokeRefreshTokensForUser(ctx.userId);
  await audit(ctx, "account:sessions-revoke-all", "account");
  return json({ ok: true });
});
