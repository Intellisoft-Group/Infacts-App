import { prisma } from "./prisma";

export const MAX_ADMIN_SESSIONS = 3;
const ADMIN_SESSION_MS = 12 * 60 * 60 * 1000;

/** Drop expired rows, then oldest live sessions so at most `keep` remain before a new login. */
export async function pruneAdminSessions(userId: string, keep = MAX_ADMIN_SESSIONS - 1) {
  const now = new Date();
  await prisma.adminSession.deleteMany({ where: { userId, expiresAt: { lte: now } } });
  const live = await prisma.adminSession.findMany({
    where: { userId, expiresAt: { gt: now } },
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });
  const overflow = live.length - keep;
  if (overflow > 0) {
    const drop = live.slice(0, overflow).map((s) => s.id);
    await prisma.adminSession.deleteMany({ where: { id: { in: drop } } });
  }
}

export async function createAdminSession(userId: string, meta?: { userAgent?: string | null; ip?: string | null }) {
  await pruneAdminSessions(userId, MAX_ADMIN_SESSIONS - 1);
  return prisma.adminSession.create({
    data: {
      userId,
      userAgent: meta?.userAgent?.slice(0, 240) || null,
      ip: meta?.ip?.slice(0, 80) || null,
      expiresAt: new Date(Date.now() + ADMIN_SESSION_MS),
    },
  });
}

export async function getLiveAdminSession(userId: string, sessionId: string) {
  const now = new Date();
  return prisma.adminSession.findFirst({
    where: { id: sessionId, userId, expiresAt: { gt: now } },
  });
}

export async function revokeAdminSession(sessionId: string, userId?: string) {
  await prisma.adminSession.deleteMany({
    where: { id: sessionId, ...(userId ? { userId } : {}) },
  });
}

export async function revokeAllAdminSessions(userId: string, exceptId?: string) {
  await prisma.adminSession.deleteMany({
    where: { userId, ...(exceptId ? { NOT: { id: exceptId } } : {}) },
  });
}

export function deviceLabel(userAgent: string | null | undefined) {
  const ua = userAgent || "";
  if (/Edg\//i.test(ua)) return "Edge";
  if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) return "Chrome";
  if (/Firefox\//i.test(ua)) return "Firefox";
  if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) return "Safari";
  if (/Mobile|Android|iPhone/i.test(ua)) return "Mobile browser";
  return ua ? "Browser" : "Unknown device";
}
