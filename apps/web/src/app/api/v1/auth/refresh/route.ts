import { prisma } from "@/lib/prisma";
import { hashToken, verifyRefreshToken } from "@/lib/auth";
import { json } from "@/lib/api";
import { ApiError, readBody, str, wrap } from "@/lib/http";
import { issueSession } from "@/lib/session";

export const POST = wrap(async (req) => {
  const b = await readBody(req);
  const token = str(b.refreshToken, 2000);
  if (!token) throw new ApiError("refreshToken required", 422);
  let userId: string;
  try {
    userId = await verifyRefreshToken(token);
  } catch {
    throw new ApiError("Invalid refresh token", 401);
  }
  // rotate
  await prisma.refreshToken.deleteMany({ where: { tokenHash: hashToken(token) } });
  const exists = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
  if (!exists) throw new ApiError("Invalid refresh token", 401);
  return json(await issueSession(userId));
});
