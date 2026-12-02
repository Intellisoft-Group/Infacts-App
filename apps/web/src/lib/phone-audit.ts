import { prisma } from "./prisma";

export type PhoneEventReason = "otp_login_bind" | "phone_login_bind" | "phone_change" | "admin_set";

/**
 * Record phone bind/change only (not every same-number login).
 * Always stamps lastLoginAt + lastLoginPhone on successful phone/OTP login via stampOtpLogin.
 */
export async function recordPhoneEvent(input: {
  userId: string;
  oldPhone: string | null | undefined;
  newPhone: string;
  reason: PhoneEventReason;
  ip?: string | null;
  userAgent?: string | null;
}) {
  const oldPhone = input.oldPhone ?? null;
  const newPhone = input.newPhone;
  if (
    oldPhone === newPhone &&
    input.reason !== "otp_login_bind" &&
    input.reason !== "phone_login_bind"
  ) {
    return;
  }

  await prisma.phoneChangeLog.create({
    data: {
      userId: input.userId,
      oldPhone,
      newPhone,
      reason: input.reason,
      ip: input.ip ?? null,
      userAgent: input.userAgent ?? null,
    },
  });
}

/** Update last-login stamps without flooding PhoneChangeLog. */
export async function stampOtpLogin(userId: string, phone: string) {
  await prisma.user.update({
    where: { id: userId },
    data: { lastLoginAt: new Date(), lastLoginPhone: phone },
  });
}
