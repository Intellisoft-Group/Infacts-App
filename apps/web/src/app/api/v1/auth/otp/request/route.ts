import { prisma } from "@/lib/prisma";
import { generateOtp, hashOtp, isOtpDevMode, isOtpEnabled } from "@/lib/auth";
import { json } from "@/lib/api";
import { ApiError, normalizePhone, readBody, str, wrap } from "@/lib/http";
import { assertPublicRateLimit } from "@/lib/public-rate-limit";

function smsConfigured() {
  return !!(process.env.MSG91_AUTH_KEY || process.env.SMS_API_KEY);
}

export const POST = wrap(async (req) => {
  if (!isOtpEnabled()) {
    throw new ApiError("Phone OTP is temporarily unavailable", 503);
  }
  await assertPublicRateLimit(req, "otp-request", 20, 10 * 60_000);
  const b = await readBody(req);
  const raw = str(b.phone, 20);
  if (!raw || raw.replace(/\D/g, "").length < 10) throw new ApiError("Valid phone required", 422);
  const phone = normalizePhone(raw);

  const recent = await prisma.otpChallenge.count({
    where: { phone, createdAt: { gte: new Date(Date.now() - 10 * 60_000) } },
  });
  if (recent >= 5) throw new ApiError("Too many OTP requests. Try again later.", 429);

  const code = generateOtp();
  const dev = isOtpDevMode();
  if (!dev && !smsConfigured()) {
    throw new ApiError("SMS is not configured. OTP cannot be sent.", 503);
  }

  await prisma.otpChallenge.create({
    data: { phone, codeHash: hashOtp(code), expiresAt: new Date(Date.now() + 5 * 60_000) },
  });
  // Live MSG91/SMS send waits for keys; fail-closed above. Dev echoes the code.
  return json({ ok: true, phone, expiresInSec: 300, ...(dev ? { devCode: code } : {}) });
});
