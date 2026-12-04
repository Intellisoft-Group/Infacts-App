import { json } from "@/lib/api";
import { wrap, type IdCtx } from "@/lib/http";
import { assertPublicRateLimit } from "@/lib/public-rate-limit";
import { recordAdImpression } from "@/lib/ad-events";

export const POST = wrap<IdCtx>(async (req, { params }) => {
  await assertPublicRateLimit(req, "ad-impression", 120, 60_000);
  const { id } = await params;
  await assertPublicRateLimit(req, `ad-impression:${id}`, 8, 60_000);
  const ok = await recordAdImpression(id);
  return json({ ok });
});
