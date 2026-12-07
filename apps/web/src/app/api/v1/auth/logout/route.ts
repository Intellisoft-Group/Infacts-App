import { prisma } from "@/lib/prisma";
import { clearAdminSession, hashToken } from "@/lib/auth";
import { json } from "@/lib/api";
import { currentUser, readBody, str, wrap } from "@/lib/http";

export const POST = wrap(async (req) => {
  const b = await readBody(req);
  const token = str(b.refreshToken, 2000);
  if (token) await prisma.refreshToken.deleteMany({ where: { tokenHash: hashToken(token) } });
  const user = await currentUser(req);
  if (user && !token) await prisma.refreshToken.deleteMany({ where: { userId: user.id } });
  if (b.fcmToken && typeof b.fcmToken === "string") {
    await prisma.fcmToken.deleteMany({ where: { token: b.fcmToken } });
  }
  await clearAdminSession();
  return json({ ok: true });
});
