import type { AdFormat, Campaign, Reach } from "@prisma/client";
import { ALL_FEED_AD_FORMATS, creativeLiveBlockReason } from "./ad-creative";
import { prisma } from "./prisma";
import { getSetting } from "./settings";
import { ancestorsOf, descendantIds, resolveNewsPlaceId } from "./locations";

/** In-feed formats with Reader support. */
export const FEED_AD_FORMATS: AdFormat[] = [...ALL_FEED_AD_FORMATS];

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

/**
 * Max ad slots inserted per feed page response.
 * Desk setting key remains `ads.maxPerReaderPerDay` for backwards compatibility;
 * product meaning is per feed page (not a daily reader store).
 */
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
  ctx: {
    hasPlace: boolean;
    readerLocationId: string | null;
    names: Set<string>;
    levels: Set<string>;
    locTrees: Map<string, Set<string>>;
  },
) {
  const td = c.targetDistrict?.trim();
  if (td) {
    if (td.startsWith("loc:")) {
      if (!ctx.readerLocationId) return false;
      const tree = ctx.locTrees.get(td);
      return !!tree?.has(ctx.readerLocationId);
    }
    // Legacy free-text district / place name.
    if (!ctx.hasPlace) return false;
    return nameMatch(ctx.names, td);
  }
  if (!c.targetReach || c.targetReach === "NATIONAL") return true;
  if (!ctx.hasPlace) return false;
  // Match reach against the reader's place ancestry levels.
  if (c.targetReach === "STATE") return ctx.levels.has("STATE");
  if (c.targetReach === "DISTRICT") return ctx.levels.has("DISTRICT");
  if (c.targetReach === "LOCAL") {
    return ctx.levels.has("LOCALITY") || ctx.levels.has("MANDAL") || ctx.levels.has("PINCODE");
  }
  return true;
}

/**
 * LIVE campaigns in flight, limited to feed-supported formats.
 * Includes advertiser for sponsor label in serializeAd.
 * Optional locationId applies targetReach / targetDistrict filters.
 * `targetDistrict` may be `loc:<locationId>` (place + descendants, same as push).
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
  let levels = new Set<string>();
  const readerLocationId = opts?.locationId?.trim() || null;
  const hasPlace = !!readerLocationId;
  if (readerLocationId) {
    const chain = await ancestorsOf(readerLocationId);
    names = new Set(chain.map((r) => r.name.trim().toLowerCase()).filter(Boolean));
    levels = new Set(chain.map((r) => String(r.level || "").toUpperCase()).filter(Boolean));
  }

  const locKeys = [
    ...new Set(
      rows
        .map((c) => c.targetDistrict?.trim() || "")
        .filter((td) => td.startsWith("loc:")),
    ),
  ];
  const locTrees = new Map<string, Set<string>>();
  await Promise.all(
    locKeys.map(async (key) => {
      const rawId = key.slice(4).trim();
      if (!rawId) {
        locTrees.set(key, new Set());
        return;
      }
      const placeId = await resolveNewsPlaceId(rawId);
      if (!placeId) {
        locTrees.set(key, new Set());
        return;
      }
      const desc = await descendantIds(placeId);
      locTrees.set(key, new Set([placeId, ...desc]));
    }),
  );

  return rows.filter((c) =>
    matchesTarget(c, { hasPlace, readerLocationId, names, levels, locTrees }),
  );
}

/** End expired LIVE campaigns, then promote due SCHEDULED → LIVE. Returns promoted count. */
export async function publishDueCampaigns() {
  const now = new Date();
  await prisma.campaign.updateMany({
    where: { status: "LIVE", endAt: { not: null, lt: now } },
    data: { status: "ENDED" },
  });
  // Same creative gate as Desk Go LIVE — incomplete SCHEDULED stays SCHEDULED.
  const due = await prisma.campaign.findMany({
    where: {
      status: "SCHEDULED",
      AND: [
        { OR: [{ startAt: null }, { startAt: { lte: now } }] },
        { OR: [{ endAt: null }, { endAt: { gte: now } }] },
      ],
    },
    select: {
      id: true,
      format: true,
      creative: true,
      headline: true,
      imageUrl: true,
      ctaUrl: true,
    },
  });
  let promoted = 0;
  for (const row of due) {
    const block = feedLiveBlockReason({
      status: "LIVE",
      format: row.format,
      creative: row.creative,
      headline: row.headline,
      imageUrl: row.imageUrl,
      ctaUrl: row.ctaUrl,
    });
    if (block) continue;
    await prisma.campaign.update({
      where: { id: row.id },
      data: { status: "LIVE" },
    });
    promoted += 1;
  }
  return promoted;
}

/**
 * Block LIVE when format payload is incomplete.
 * Pass creative / headline / image / cta from the write body or existing row.
 */
export function feedLiveBlockReason(
  data: {
    format?: unknown;
    status?: unknown;
    creative?: unknown;
    headline?: unknown;
    imageUrl?: unknown;
    ctaUrl?: unknown;
  },
  existing?: {
    format?: string | null;
    creative?: unknown;
    headline?: string | null;
    imageUrl?: string | null;
    ctaUrl?: string | null;
  },
): string | null {
  const status = data.status != null ? String(data.status) : null;
  const format = (data.format != null ? String(data.format) : existing?.format) ?? null;
  if (status !== "LIVE") return null;
  if (!format) return "Campaign format required to go live";
  if (!FEED_AD_FORMATS.includes(format as AdFormat)) {
    return `${format} is not an in-feed format`;
  }
  const creative = data.creative !== undefined ? data.creative : existing?.creative;
  return creativeLiveBlockReason(format, creative, {
    headline: data.headline != null ? String(data.headline) : existing?.headline,
    imageUrl: data.imageUrl != null ? String(data.imageUrl) : existing?.imageUrl,
    ctaUrl: data.ctaUrl != null ? String(data.ctaUrl) : existing?.ctaUrl,
  });
}
