import { prisma } from "./prisma";
import { asCreative, normalizeLeadFields } from "./ad-creative";
import { ApiError } from "./http";

export { foldCreativeFromBody, flattenCampaignForEdit } from "./ad-creative";

/** Reader focused the ad card — counts as a view impression. */
export async function recordAdImpression(id: string) {
  const r = await prisma.campaign.updateMany({
    where: { id, status: "LIVE" },
    data: { impressions: { increment: 1 } },
  });
  return r.count > 0;
}

/** VIDEO: first time progress crosses ~90% (or natural end). */
export async function recordAdCompletedView(id: string) {
  const r = await prisma.campaign.updateMany({
    where: { id, status: "LIVE", format: "VIDEO" },
    data: { completedViews: { increment: 1 } },
  });
  return r.count > 0;
}

function normalizePhone(raw: string) {
  return raw.replace(/\D/g, "").replace(/^0+/, "");
}

/**
 * Lead-form submit for a LIVE LEAD_FORM campaign.
 * Soft-dedupes by campaign + phone when phone is present.
 * Increments leadsCount (and clicks) only on a new accepted lead.
 */
export async function submitAdLead(
  id: string,
  body: Record<string, unknown>,
): Promise<{ ok: true; thankYou: string; duplicate?: boolean }> {
  const campaign = await prisma.campaign.findUnique({ where: { id } });
  if (!campaign || campaign.status !== "LIVE") throw new ApiError("Ad not found", 404);
  if (campaign.format !== "LEAD_FORM") throw new ApiError("Not a lead-form ad", 422);

  const creative = asCreative(campaign.creative);
  const defs = normalizeLeadFields(creative.fields);
  const allowed = new Set(defs.map((f) => f.key));
  if (allowed.size === 0) {
    allowed.add("name");
    allowed.add("phone");
  }
  const required = new Set(defs.filter((f) => f.required).map((f) => f.key));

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
  for (const key of required) {
    if (!payload[key]) {
      const label = defs.find((d) => d.key === key)?.label || key;
      throw new ApiError(`${label} is required`, 422);
    }
  }
  if (Object.keys(payload).length === 0) {
    throw new ApiError("Lead fields required", 422);
  }
  if (body.consent !== true && body.consent !== "true") {
    throw new ApiError("Consent required", 422);
  }
  payload.consent = "true";

  const phoneNorm = payload.phone ? normalizePhone(payload.phone) : "";
  if (phoneNorm.length >= 8) {
    const recent = await prisma.adLead.findMany({
      where: { campaignId: id },
      orderBy: { createdAt: "desc" },
      take: 40,
      select: { payload: true },
    });
    const dup = recent.some((row) => {
      const p = row.payload as Record<string, unknown> | null;
      const existing = p && typeof p === "object" ? String(p.phone ?? "") : "";
      return existing && normalizePhone(existing) === phoneNorm;
    });
    if (dup) {
      return {
        ok: true,
        thankYou: creative.thankYou || "Thanks — we will call you back.",
        duplicate: true,
      };
    }
  }

  await prisma.$transaction([
    prisma.adLead.create({ data: { campaignId: id, payload } }),
    prisma.campaign.update({
      where: { id },
      data: { leadsCount: { increment: 1 }, clicks: { increment: 1 } },
    }),
  ]);

  return { ok: true, thankYou: creative.thankYou || "Thanks — we will call you back." };
}
