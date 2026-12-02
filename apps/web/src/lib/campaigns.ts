import type { AdFormat, Campaign, Reach } from "@prisma/client";
import { prisma } from "./prisma";
import { getSetting } from "./settings";
import { ancestorsOf } from "./locations";

/** Feed-ready formats only (others are desk UI until creatives are built). */
export const FEED_AD_FORMATS: AdFormat[] = ["SPONSORED_CARD"];

const FORMAT_SETTING_KEY: Record<string, string> = {
  SPONSORED_CARD: "sponsored_card",
  VIDEO: "video",
  CAROUSEL: "carousel",
  LOCAL_BUSINESS: "local_business",
  LEAD_FORM: "lead_form",
};

/** Formats allowed in the Reader feed right now. */
export async function getFeedAdFormats(): Promise<AdFormat[]> {
  const enabled = await getSetting<Record<string, boolean>>("ads.formats", {});
  return FEED_AD_FORMATS.filter((fmt) => {
    const key = FORMAT_SETTING_KEY[fmt];
    if (!key) return false;
    return enabled[key] !== false;
  });
}

/** Max ad slots inserted per feed response (uses desk "max per reader per day" setting). */
export async function getMaxAdsPerFeedPage(): Promise<number> {
  const n = await getSetting<number>("ads.maxPerReaderPerDay", 30);
  const v = Math.trunc(Number(n) || 30);
  return Math.min(100, Math.max(1, v));
}

type LiveAd = Campaign & { advertiser: { name: string } | null };

function nameMatch(haystack: Set<string>, needle: string) {
  const n = needle.trim().toLowerCase();
  if (!n) return true;
  for (const h of haystack) {
    if (h === n || h.includes(n) || n.includes(h)) return true;
  }
  return false;
}

function matchesTarget(
  c: { targetReach: Reach | null; targetDistrict: string | null },
  ctx: { hasPlace: boolean; names: Set<string> },
) {
  const td = c.targetDistrict?.trim();
  if (td) {
    if (!ctx.hasPlace) return false;
    return nameMatch(ctx.names, td);
  }
  if (!c.targetReach || c.targetReach === "NATIONAL") return true;
  // LOCAL / DISTRICT / STATE creatives need a reader place.
  return ctx.hasPlace;
}

/**
 * LIVE campaigns in flight, limited to feed-supported formats.
 * Includes advertiser for sponsor label in serializeAd.
 * Optional locationId applies targetReach / targetDistrict filters.
 */
export async function liveAds(opts?: { locationId?: string | null }) {
  const now = new Date();
  const formats = await getFeedAdFormats();
  if (formats.length === 0) return [] as LiveAd[];

  const rows = (await prisma.campaign.findMany({
    where: {
      status: "LIVE",
      format: { in: formats },
      AND: [
        { OR: [{ startAt: null }, { startAt: { lte: now } }] },
        { OR: [{ endAt: null }, { endAt: { gte: now } }] },
      ],
    },
    include: { advertiser: { select: { name: true } } },
    orderBy: { createdAt: "asc" },
  })) as LiveAd[];

  let names = new Set<string>();
  const hasPlace = !!opts?.locationId;
  if (opts?.locationId) {
    const chain = await ancestorsOf(opts.locationId);
    names = new Set(chain.map((r) => r.name.trim().toLowerCase()).filter(Boolean));
  }

  return rows.filter((c) => matchesTarget(c, { hasPlace, names }));
}

/** End expired LIVE campaigns, then promote due SCHEDULED → LIVE. Returns promoted count. */
export async function publishDueCampaigns() {
  const now = new Date();
  await prisma.campaign.updateMany({
    where: { status: "LIVE", endAt: { not: null, lt: now } },
    data: { status: "ENDED" },
  });
  const result = await prisma.campaign.updateMany({
    where: {
      status: "SCHEDULED",
      AND: [
        { OR: [{ startAt: null }, { startAt: { lte: now } }] },
        { OR: [{ endAt: null }, { endAt: { gte: now } }] },
      ],
    },
    data: { status: "LIVE" },
  });
  return result.count;
}

/** Only SPONSORED_CARD may go LIVE until other formats have feed payloads. Returns error message or null. */
export function feedLiveBlockReason(data: { format?: unknown; status?: unknown }, existingFormat?: string): string | null {
  const status = data.status != null ? String(data.status) : null;
  const format = (data.format != null ? String(data.format) : existingFormat) ?? null;
  if (status !== "LIVE") return null;
  if (!format) return "Campaign format required to go live";
  if (format !== "SPONSORED_CARD") {
    return "Only Sponsored card can go live until other formats ship in the Reader feed";
  }
  return null;
}
