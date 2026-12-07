import { prisma } from "@/lib/prisma";
import { isOtpEnabled } from "@/lib/auth";
import { json } from "@/lib/api";
import { ApiError, normalizePhone, readBody, str, wrap } from "@/lib/http";
import { issueSession } from "@/lib/session";
import { normalizeProductLang } from "@/lib/langs";
import { recordPhoneEvent, stampOtpLogin } from "@/lib/phone-audit";
import { assertPublicRateLimit } from "@/lib/public-rate-limit";

/**
 * POST /api/v1/auth/phone
 * - When AUTH_OTP is on → clients must use /auth/otp/* (410 + useOtp).
 * - When OTP is off (soft launch) → phone-only sign-in with rate limits.
 */
export const POST = wrap(async (req) => {
  if (isOtpEnabled()) {
    throw new ApiError(
      "Use OTP sign-in for this number.",
      410,
      { useOtp: true },
    );
  }

  await assertPublicRateLimit(req, "phone-login", 20, 10 * 60_000);
  const b = await readBody(req);
  const rawPhone = str(b.phone, 20);
  if (!rawPhone || rawPhone.replace(/\D/g, "").length < 10) {
    throw new ApiError("Valid phone required", 422);
  }
  const phone = normalizePhone(rawPhone);
  const language = normalizeProductLang(str(b.language, 5));
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip");
  const userAgent = req.headers.get("user-agent");

  const recentBinds = await prisma.phoneChangeLog.count({
    where: {
      newPhone: phone,
      reason: "phone_login_bind",
      createdAt: { gte: new Date(Date.now() - 10 * 60_000) },
    },
  });
  if (recentBinds >= 5) {
    throw new ApiError("Too many sign-in attempts. Try again later.", 429);
  }

  let user = await prisma.user.findUnique({ where: { phone } });
  if (!user) {
    user = await prisma.user.create({
      data: {
        phone,
        language,
        kind: "READER",
        guest: false,
      },
    });
    await recordPhoneEvent({
      userId: user.id,
      oldPhone: null,
      newPhone: phone,
      reason: "phone_login_bind",
      ip,
      userAgent,
    });
  } else if (user.guest) {
    const oldPhone = user.phone;
    user = await prisma.user.update({
      where: { id: user.id },
      data: {
        guest: false,
        phone,
        ...(language ? { language } : {}),
      },
    });
    await recordPhoneEvent({
      userId: user.id,
      oldPhone,
      newPhone: phone,
      reason: oldPhone && oldPhone !== phone ? "phone_change" : "phone_login_bind",
      ip,
      userAgent,
    });
  }

  await stampOtpLogin(user.id, phone);
  return json(await issueSession(user.id));
});
