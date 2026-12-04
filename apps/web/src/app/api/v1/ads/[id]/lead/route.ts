import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { ApiError, wrap, readBody, type IdCtx } from "@/lib/http";
import { assertPublicRateLimit } from "@/lib/public-rate-limit";
import { asCreative } from "@/lib/ad-creative";

export const POST = wrap<IdCtx>(async (req, { params }) => {
  await assertPublicRateLimit(req, "ad-lead", 30, 60_000);
  const { id } = await params;
  await assertPublicRateLimit(req, `ad-lead:${id}`, 8, 60_000);

  const campaign = await prisma.campaign.findUnique({ where: { id } });
  if (!campaign || campaign.status !== "LIVE") throw new ApiError("Ad not found", 404);
  if (campaign.format !== "LEAD_FORM") throw new ApiError("Not a lead-form ad", 422);

  const body = await readBody(req);
  const creative = asCreative(campaign.creative);
  const allowed = new Set(
    (Array.isArray(creative.fields) ? creative.fields : ["name", "phone"]).map((f) =>
      String(f).trim().toLowerCase(),
    ),
  );
  if (allowed.size === 0) allowed.add("name").add("phone");

  const bodyLower: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(body)) {
    bodyLower[String(k).toLowerCase()] = v;
  }
  const payload: Record<string, string> = {};
  for (const key of allowed) {
    const v = bodyLower[key];
    if (v == null || String(v).trim() === "") continue;
    payload[key] = String(v).trim().slice(0, 200);
  }
  if (Object.keys(payload).length === 0) {
    throw new ApiError("Lead fields required", 422);
  }
  if (body.consent !== true && body.consent !== "true") {
    throw new ApiError("Consent required", 422);
  }
  payload.consent = "true";

  await prisma.adLead.create({
    data: { campaignId: id, payload },
  });

  return json({ ok: true, thankYou: creative.thankYou || "Thanks — we will call you back." });
});
