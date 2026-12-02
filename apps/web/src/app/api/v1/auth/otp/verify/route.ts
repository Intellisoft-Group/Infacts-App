import { prisma } from "@/lib/prisma";
import { hashOtp, isOtpDevMode, isOtpEnabled, safeEqual } from "@/lib/auth";
import { json } from "@/lib/api";
import { ApiError, normalizePhone, readBody, str, wrap } from "@/lib/http";
import { issueSession } from "@/lib/session";
import { normalizeProductLang } from "@/lib/langs";
import { recordPhoneEvent, stampOtpLogin } from "@/lib/phone-audit";

export const POST = wrap(async (req) => {
  if (!isOtpEnabled()) {
    throw new ApiError("Phone OTP is temporarily unavailable", 503);
  }
  const b = await readBody(req);
  const rawPhone = str(b.phone, 20);
  const code = str(String(b.code ?? ""), 8);
  if (!rawPhone || !code) throw new ApiError("phone and code required", 422);
  const phone = normalizePhone(rawPhone);
  const dev = isOtpDevMode();
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip");
  const userAgent = req.headers.get("user-agent");

  const challenge = await prisma.otpChallenge.findFirst({
    where: { phone, consumed: false, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
  });

  let ok = false;
  if (challenge && safeEqual(challenge.codeHash, hashOtp(code))) ok = true;
  // Fixed 123456 only in non-production OTP_DEV_MODE.
  if (!ok && dev && code === "123456") ok = true;
  if (!ok) throw new ApiError("Invalid or expired code", 401);
  if (challenge) await prisma.otpChallenge.update({ where: { id: challenge.id }, data: { consumed: true } });

  const client = str(b.client, 20)?.toLowerCase() ?? "";
  const softReporter = dev && client === "reporter";

  let user = await prisma.user.findUnique({ where: { phone } });
  let boundPhone = false;
  if (!user) {
    const language = normalizeProductLang(str(b.language, 5));
    user = await prisma.user.create({
      data: {
        phone,
        language,
        kind: softReporter ? "CONTRIBUTOR" : "READER",
        name: softReporter ? "Reporter" : null,
        guest: false,
      },
    });
    boundPhone = true;
    await recordPhoneEvent({
      userId: user.id,
      oldPhone: null,
      newPhone: phone,
      reason: "otp_login_bind",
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
        ...(softReporter && user.kind === "READER" ? { kind: "CONTRIBUTOR" as const } : {}),
      },
    });
    boundPhone = true;
    await recordPhoneEvent({
      userId: user.id,
      oldPhone,
      newPhone: phone,
      reason: oldPhone && oldPhone !== phone ? "phone_change" : "otp_login_bind",
      ip,
      userAgent,
    });
  } else if (softReporter && user.kind === "READER") {
    user = await prisma.user.update({
      where: { id: user.id },
      data: { kind: "CONTRIBUTOR" },
    });
  }
  void boundPhone;
  await stampOtpLogin(user.id, phone);

  // Dev-only reporter unlock when OTP_DEV_MODE is on (never in production).
  if (softReporter) {
    const open = await prisma.contributorApplication.findFirst({
      where: { userId: user.id },
      orderBy: { updatedAt: "desc" },
    });
    if (!open) {
      await prisma.contributorApplication.create({
        data: {
          userId: user.id,
          status: "APPROVED",
          fullName: user.name ?? "Reporter",
          city: "Bestavaripeta",
          languages: ["en", "te", "hi", "ta", "kn"],
          about: "Local development reporter access.",
        },
      });
    } else if (open.status !== "APPROVED") {
      await prisma.contributorApplication.update({
        where: { id: open.id },
        data: { status: "APPROVED", rejectReason: null },
      });
    }
    if (!user.contributorId) {
      await prisma.user.update({
        where: { id: user.id },
        data: { contributorId: `C-${user.id.slice(-6).toUpperCase()}` },
      });
    }
  }

  if (challenge) await prisma.otpChallenge.update({ where: { id: challenge.id }, data: { userId: user.id } });

  return json(await issueSession(user.id));
});
