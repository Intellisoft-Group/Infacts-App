import { prisma } from "@/lib/prisma";
import { setAdminSession, verifyPassword } from "@/lib/auth";
import { json } from "@/lib/api";
import { ApiError, normalizePhone, readBody, str, wrap } from "@/lib/http";
import { loadUserWithStaff } from "@/lib/session";
import { serializeUser, type UserWithStaff } from "@/lib/serializers";
import { verifyTotp } from "@/lib/totp";
import { verifyMathCaptcha } from "@/lib/math-captcha";
import { checkLoginRateLimit, clearLoginAttempts, clientIp, recordLoginAttempt } from "@/lib/login-rate-limit";
import { MAX_ADMIN_SESSIONS } from "@/lib/admin-sessions";

/** Staff desk password login. Cookie session + desk-bound Bearer (no long-lived refresh). */
export const POST = wrap(async (req) => {
  const ip = clientIp(req);
  const limitedMs = await checkLoginRateLimit(ip);
  if (limitedMs != null) {
    throw new ApiError("Too many sign-in attempts. Try again later.", 429, {
      retryAfterSec: Math.ceil(limitedMs / 1000),
    });
  }

  const b = await readBody(req);
  const identifier = str(b.identifier ?? b.email ?? b.phone, 120);
  const password = typeof b.password === "string" ? b.password : "";
  const code = typeof b.code === "string" ? b.code.trim() : "";
  const captchaToken = typeof b.captchaToken === "string" ? b.captchaToken : "";
  const captchaAnswer = b.captchaAnswer;
  if (!identifier || !password) throw new ApiError("identifier and password required", 422);

  if (!verifyMathCaptcha(captchaToken, captchaAnswer)) {
    await recordLoginAttempt(ip);
    throw new ApiError("Incorrect security answer. Refresh and try again.", 403, { captchaInvalid: true });
  }

  const isEmail = identifier.includes("@");
  const user = await prisma.user.findFirst({
    where: isEmail
      ? { email: identifier.toLowerCase() }
      : { phone: normalizePhone(identifier) },
    include: { staff: true },
  });
  const ok = !!user?.staff && user.staff.active && (await verifyPassword(password, user.staff.passwordHash));
  if (!user || !ok) {
    await recordLoginAttempt(ip);
    throw new ApiError("Invalid credentials", 401);
  }

  const staff = user.staff!;
  if (staff.totpEnabled) {
    if (!code) {
      throw new ApiError("Authenticator code required", 401, { needsTotp: true });
    }
    if (!staff.totpSecret || !verifyTotp(staff.totpSecret, code)) {
      await recordLoginAttempt(ip);
      throw new ApiError("Invalid authenticator code", 401, { needsTotp: true });
    }
  }

  await clearLoginAttempts(ip);
  const { accessToken } = await setAdminSession(user.id, {
    userAgent: req.headers.get("user-agent"),
    ip,
  });
  await prisma.auditLog.create({
    data: { staffId: staff.id, action: "login", area: "auth" },
  });
  const full = await loadUserWithStaff(user.id);
  return json({
    accessToken,
    expiresIn: 12 * 60 * 60,
    user: serializeUser(full as UserWithStaff),
    maxAdminSessions: MAX_ADMIN_SESSIONS,
  });
});
