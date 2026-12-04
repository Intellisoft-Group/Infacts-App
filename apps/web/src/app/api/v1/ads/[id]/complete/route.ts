import { json } from "@/lib/api";
import { wrap, type IdCtx } from "@/lib/http";
import { assertPublicRateLimit } from "@/lib/public-rate-limit";
import { recordAdCompletedView } from "@/lib/ad-events";

export const POST = wrap<IdCtx>(async (req, { params }) => {
  await assertPublicRateLimit(req, "ad-complete", 60, 60_000);
  const { id } = await params;
  await assertPublicRateLimit(req, `ad-complete:${id}`, 6, 60_000);
  const ok = await recordAdCompletedView(id);
  return json({ ok });
});
