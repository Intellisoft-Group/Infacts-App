import { prisma } from "@/lib/prisma";
import { verifyPassword } from "@/lib/auth";
import { json } from "@/lib/api";
import { ApiError, readBody, str, wrap } from "@/lib/http";
import { audit, getStaffFromRequest } from "@/lib/admin-guard";
import { generateTotpSecret, totpUri, verifyTotp } from "@/lib/totp";

/** GET — { enabled } */
export const GET = wrap(async (req) => {
  const ctx = await getStaffFromRequest(req);
  if (!ctx) throw new ApiError("Unauthorized", 401);
  const staff = await prisma.staff.findUniqueOrThrow({
    where: { id: ctx.staffId },
    select: { totpEnabled: true },
  });
  return json({ enabled: staff.totpEnabled });
});

/**
 * POST { action: "start" | "confirm" | "disable", code?, password? }
 * start → pending secret (enabled stays false until confirm)
 * confirm → { code } verifies against pending secret, enables
 * disable → { password, code? } clears secret
 */
export const POST = wrap(async (req) => {
  const ctx = await getStaffFromRequest(req);
  if (!ctx) throw new ApiError("Unauthorized", 401);
  const b = await readBody(req);
  const action = str(b.action, 20);
  const staff = await prisma.staff.findUniqueOrThrow({
    where: { id: ctx.staffId },
    include: { user: { select: { email: true } } },
  });

  if (action === "start") {
    if (staff.totpEnabled) throw new ApiError("Authenticator is already on", 409);
    const secret = generateTotpSecret();
    await prisma.staff.update({ where: { id: staff.id }, data: { totpSecret: secret, totpEnabled: false } });
    const email = staff.user.email || ctx.email || "staff";
    const uri = totpUri(secret, email);
    await audit(ctx, "account:totp-start", "account");
    return json({ secret, uri, enabled: false });
  }

  if (action === "confirm") {
    const code = typeof b.code === "string" ? b.code.trim() : "";
    if (!staff.totpSecret) throw new ApiError("Start authenticator setup first", 422);
    if (!verifyTotp(staff.totpSecret, code)) throw new ApiError("Invalid authenticator code", 422);
    await prisma.staff.update({ where: { id: staff.id }, data: { totpEnabled: true } });
    await audit(ctx, "account:totp-enable", "account");
    return json({ enabled: true });
  }

  if (action === "disable") {
    const password = typeof b.password === "string" ? b.password : "";
    if (!password || !(await verifyPassword(password, staff.passwordHash))) {
      throw new ApiError("Current password is incorrect", 403);
    }
    if (staff.totpEnabled) {
      const code = typeof b.code === "string" ? b.code.trim() : "";
      if (!staff.totpSecret || !verifyTotp(staff.totpSecret, code)) {
        throw new ApiError("Invalid authenticator code", 422);
      }
    }
    await prisma.staff.update({ where: { id: staff.id }, data: { totpSecret: null, totpEnabled: false } });
    await audit(ctx, "account:totp-disable", "account");
    return json({ enabled: false });
  }

  throw new ApiError("action must be start, confirm or disable", 422);
});
