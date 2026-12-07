import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { ApiError, readBody, str, wrap } from "@/lib/http";
import { requireContributor } from "@/lib/contributor";

export const dynamic = "force-dynamic";

export const GET = wrap(async (req) => {
  const user = await requireContributor(req);
  const profile = await prisma.payoutProfile.findUnique({ where: { userId: user.id } });
  return json({ profile: profile ? { upiId: profile.upiId, pan: profile.pan } : { upiId: null, pan: null } });
});

export const PUT = wrap(async (req) => {
  const user = await requireContributor(req);
  const b = await readBody(req);
  const upiId = str(b.upiId, 80);
  const pan = str(b.pan, 10)?.toUpperCase();
  if (upiId && !/^[\w.\-]{2,}@[\w]{2,}$/.test(upiId)) throw new ApiError("Invalid UPI ID", 422);
  if (pan && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan)) throw new ApiError("Invalid PAN", 422);
  const profile = await prisma.payoutProfile.upsert({
    where: { userId: user.id },
    update: { upiId: upiId ?? null, pan: pan ?? null },
    create: { userId: user.id, upiId, pan },
  });
  return json({ profile: { upiId: profile.upiId, pan: profile.pan } });
});
