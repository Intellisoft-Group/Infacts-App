import { createHash, randomBytes, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";
import { ApiError } from "./http";

export const CSRF_COOKIE = "infacts_csrf";
export const CSRF_HEADER = "x-infacts-csrf";

export function newCsrfToken() {
  return randomBytes(32).toString("base64url");
}

export async function setCsrfCookie(token = newCsrfToken()) {
  const jar = await cookies();
  jar.set(CSRF_COOKIE, token, {
    httpOnly: false,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 12,
  });
  return token;
}

export async function clearCsrfCookie() {
  const jar = await cookies();
  jar.delete(CSRF_COOKIE);
}

function safeMatch(a: string, b: string) {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

/** Cookie-auth mutating requests must send matching CSRF header. Bearer desk tokens skip. */
export function assertCsrfForCookieAuth(req: Request) {
  const authz = req.headers.get("authorization");
  if (authz?.startsWith("Bearer ")) return;

  const method = req.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return;

  const cookieHeader = req.headers.get("cookie") || "";
  const match = cookieHeader.match(/(?:^|;\s*)infacts_csrf=([^;]+)/);
  const cookieVal = match?.[1] ? decodeURIComponent(match[1]) : "";
  const headerVal = req.headers.get(CSRF_HEADER)?.trim() || "";
  if (!cookieVal || !headerVal || !safeMatch(cookieVal, headerVal)) {
    throw new ApiError("CSRF check failed", 403);
  }
}

/** Hash helper for optional one-time captcha nonce tracking. */
export function sha256Hex(s: string) {
  return createHash("sha256").update(s).digest("hex");
}
