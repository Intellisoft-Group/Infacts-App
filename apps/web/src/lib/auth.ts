import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { createHash, randomInt, timingSafeEqual } from "crypto";
import bcrypt from "bcryptjs";
import { prisma } from "./prisma";
import type { AccessLevel, User } from "@prisma/client";
import { requireSecret } from "./secrets";
import { clearCsrfCookie, setCsrfCookie } from "./csrf";

const encoder = new TextEncoder();

function jwtSecret() {
  return encoder.encode(
    requireSecret("JWT_SECRET", process.env.JWT_SECRET, { allowDevFallback: "dev-secret" })
  );
}

function refreshSecret() {
  return encoder.encode(
    requireSecret("JWT_REFRESH_SECRET", process.env.JWT_REFRESH_SECRET, {
      allowDevFallback: "dev-refresh",
    })
  );
}

export type TokenPayload = {
  sub: string;
  kind: string;
  staff?: boolean;
  /** Admin console session id (AdminSession.id) when present. */
  sid?: string;
  /** Desk-issued token — admin APIs require a live AdminSession. */
  desk?: boolean;
};

export async function signAccessToken(payload: TokenPayload, expiresIn = "15m") {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(expiresIn)
    .sign(jwtSecret());
}

export async function signRefreshToken(userId: string) {
  const token = await new SignJWT({ sub: userId, typ: "refresh" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("30d")
    .sign(refreshSecret());
  const tokenHash = hashToken(token);
  await prisma.refreshToken.create({
    data: {
      tokenHash,
      userId,
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    },
  });
  return token;
}

export async function verifyAccessToken(token: string) {
  const { payload } = await jwtVerify(token, jwtSecret());
  return payload as unknown as TokenPayload & { iat: number; exp: number };
}

export async function verifyRefreshToken(token: string) {
  const { payload } = await jwtVerify(token, refreshSecret());
  const tokenHash = hashToken(token);
  const stored = await prisma.refreshToken.findUnique({ where: { tokenHash } });
  if (!stored || stored.expiresAt < new Date()) {
    throw new Error("Invalid refresh token");
  }
  return payload.sub as string;
}

export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function hashOtp(code: string) {
  return createHash("sha256").update(code).digest("hex");
}

/** Dev OTP shortcut — never active when NODE_ENV=production. */
export function isOtpDevMode() {
  return process.env.OTP_DEV_MODE === "true" && process.env.NODE_ENV !== "production";
}

export function generateOtp() {
  if (isOtpDevMode()) return "123456";
  return String(randomInt(100000, 999999));
}

/**
 * Phone OTP gate.
 * - AUTH_OTP_ENABLED=true/false forces on/off
 * - unset → auto-on when MSG91_AUTH_KEY or SMS_API_KEY is present
 */
export function isOtpEnabled() {
  const v = (process.env.AUTH_OTP_ENABLED ?? "").trim().toLowerCase();
  if (v === "0" || v === "false" || v === "no" || v === "off") return false;
  if (v === "1" || v === "true" || v === "yes" || v === "on") return true;
  return !!(process.env.MSG91_AUTH_KEY || process.env.SMS_API_KEY);
}

export async function hashPassword(password: string) {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, hash: string) {
  return bcrypt.compare(password, hash);
}

export function safeEqual(a: string, b: string) {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

export async function getBearerUser(authHeader: string | null): Promise<User | null> {
  if (!authHeader?.startsWith("Bearer ")) return null;
  try {
    const payload = await verifyAccessToken(authHeader.slice(7));
    // Desk tokens must stay bound to a live AdminSession. App/mobile JWTs (even staff:true) do not.
    if (payload.desk) {
      if (!payload.sid) return null;
      const { getLiveAdminSession } = await import("./admin-sessions");
      const live = await getLiveAdminSession(payload.sub, payload.sid);
      if (!live) return null;
    }
    return prisma.user.findUnique({ where: { id: payload.sub } });
  } catch {
    return null;
  }
}

/** Parse Bearer payload without loading the user (admin gate). */
export async function getBearerPayload(authHeader: string | null): Promise<TokenPayload | null> {
  if (!authHeader?.startsWith("Bearer ")) return null;
  try {
    return await verifyAccessToken(authHeader.slice(7));
  } catch {
    return null;
  }
}

/** Drop all refresh tokens for a user (desk logout / password change / session wipe). */
export async function revokeRefreshTokensForUser(userId: string) {
  await prisma.refreshToken.deleteMany({ where: { userId } });
}

export async function setAdminSession(
  userId: string,
  meta?: { userAgent?: string | null; ip?: string | null }
): Promise<{ sessionId: string; accessToken: string }> {
  const { createAdminSession } = await import("./admin-sessions");
  const session = await createAdminSession(userId, meta);
  const token = await signAccessToken(
    { sub: userId, kind: "STAFF", staff: true, desk: true, sid: session.id },
    "12h"
  );
  const jar = await cookies();
  jar.set("infacts_admin", token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 12,
  });
  await setCsrfCookie();
  return { sessionId: session.id, accessToken: token };
}

export async function clearAdminSession() {
  const jar = await cookies();
  const token = jar.get("infacts_admin")?.value;
  let userId: string | undefined;
  if (token) {
    try {
      const payload = await verifyAccessToken(token);
      userId = payload.sub;
      if (payload.sid) {
        const { revokeAdminSession } = await import("./admin-sessions");
        await revokeAdminSession(payload.sid, payload.sub);
      }
    } catch {
      /* expired cookie */
    }
  }
  if (userId) await revokeRefreshTokensForUser(userId);
  jar.delete("infacts_admin");
  await clearCsrfCookie();
}

export async function getAdminSessionUser() {
  const jar = await cookies();
  const token = jar.get("infacts_admin")?.value;
  if (!token) return null;
  try {
    const payload = await verifyAccessToken(token);
    if (!payload.staff) return null;
    // Require a live AdminSession row — legacy cookies without sid must re-login.
    if (!payload.sid) {
      jar.delete("infacts_admin");
      return null;
    }
    const { getLiveAdminSession } = await import("./admin-sessions");
    const live = await getLiveAdminSession(payload.sub, payload.sid);
    if (!live) {
      jar.delete("infacts_admin");
      return null;
    }
    return prisma.user.findUnique({
      where: { id: payload.sub },
      include: { staff: { include: { role: { include: { permissions: true } } } } },
    });
  } catch {
    return null;
  }
}

/** Current admin session id from cookie, if any. */
export async function getAdminSessionId(): Promise<string | null> {
  const jar = await cookies();
  const token = jar.get("infacts_admin")?.value;
  if (!token) return null;
  try {
    const payload = await verifyAccessToken(token);
    return payload.sid ?? null;
  } catch {
    return null;
  }
}

export function accessFor(
  permissions: { area: string; level: AccessLevel }[] | undefined,
  area: string
): AccessLevel {
  const row = permissions?.find((p) => p.area === area);
  return row?.level ?? "NONE";
}

export function canView(level: AccessLevel) {
  return level === "VIEW" || level === "EDIT" || level === "FULL";
}

export function canEdit(level: AccessLevel) {
  return level === "EDIT" || level === "FULL";
}
