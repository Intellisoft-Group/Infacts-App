import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { ApiError, currentUser, readBody, str, wrap } from "@/lib/http";
import { assertPublicRateLimit } from "@/lib/public-rate-limit";

export const POST = wrap(async (req) => {
  await assertPublicRateLimit(req, "grievance", 8, 60 * 60_000);
  const user = await currentUser(req);
  const b = await readBody(req);
  const body = str(b.body ?? b.message, 4000);
  if (!body) throw new ApiError("message required", 422);
  const subject = str(b.subject, 160) ?? body.slice(0, 80);
  const g = await prisma.grievance.create({
    data: {
      userId: user?.id,
      name: str(b.name, 80) ?? user?.name ?? undefined,
      email: str(b.email, 120) ?? user?.email ?? undefined,
      phone: str(b.phone, 20) ?? user?.phone ?? undefined,
      subject,
      body,
    },
  });
  return json({ ok: true, id: g.id, status: g.status }, 201);
});
