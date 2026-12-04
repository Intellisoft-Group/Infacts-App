import { json } from "@/lib/api";
import { wrap, readBody, type IdCtx } from "@/lib/http";
import { assertPublicRateLimit } from "@/lib/public-rate-limit";
import { submitAdLead } from "@/lib/ad-events";

export const POST = wrap<IdCtx>(async (req, { params }) => {
  await assertPublicRateLimit(req, "ad-lead", 30, 60_000);
  const { id } = await params;
  await assertPublicRateLimit(req, `ad-lead:${id}`, 8, 60_000);

  const body = await readBody(req);
  const result = await submitAdLead(id, body);
  return json(result);
});
