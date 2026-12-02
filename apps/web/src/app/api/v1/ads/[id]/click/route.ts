import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { wrap, type IdCtx } from "@/lib/http";
import { assertPublicRateLimit } from "@/lib/public-rate-limit";

export const POST = wrap<IdCtx>(async (req, { params }) => {
  // Cap click fraud: per-IP overall + per campaign+IP.
  await assertPublicRateLimit(req, "ad-click", 60, 60_000);
  const { id } = await params;
  await assertPublicRateLimit(req, `ad-click:${id}`, 12, 60_000);

  await prisma.campaign.updateMany({ where: { id }, data: { clicks: { increment: 1 } } });
  return json({ ok: true });
});
