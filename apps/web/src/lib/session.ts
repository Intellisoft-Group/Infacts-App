import { prisma } from "./prisma";
import { signAccessToken, signRefreshToken } from "./auth";
import { serializeUser, type UserWithStaff } from "./serializers";

export async function loadUserWithStaff(userId: string) {
  return prisma.user.findUnique({
    where: { id: userId },
    include: {
      staff: { include: { role: { include: { permissions: true } } } },
      applications: { select: { status: true, updatedAt: true }, orderBy: { updatedAt: "desc" }, take: 5 },
    },
  });
}

export async function issueSession(userId: string) {
  const user = await loadUserWithStaff(userId);
  if (!user) throw new Error("User not found");
  // App/mobile session — never mark desk. Desk login uses setAdminSession (desk+sid).
  const accessToken = await signAccessToken({
    sub: user.id,
    kind: user.kind,
    staff: false,
  });
  const refreshToken = await signRefreshToken(user.id);
  return {
    accessToken,
    refreshToken,
    expiresIn: 15 * 60,
    user: serializeUser(user as UserWithStaff),
  };
}
