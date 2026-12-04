import type { AdFormat } from "@prisma/client";

export type CarouselTile = {
  title?: string;
  name?: string;
  imageUrl?: string;
  price?: string;
  url?: string;
};

export type AdCreative = {
  videoUrl?: string;
  durationSec?: number;
  posterUrl?: string;
  tiles?: CarouselTile[];
  phone?: string;
  whatsapp?: string;
  mapsUrl?: string;
  hours?: string;
  fields?: string[];
  consentText?: string;
  thankYou?: string;
};

export function asCreative(raw: unknown): AdCreative {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  return raw as AdCreative;
}

/** Per-format payload required before a campaign may go LIVE. */
export function creativeLiveBlockReason(
  format: string,
  creativeRaw: unknown,
  shared: { headline?: string | null; imageUrl?: string | null; ctaUrl?: string | null },
): string | null {
  const c = asCreative(creativeRaw);
  const headline = (shared.headline || "").trim();
  if (!headline) return "Headline required to go live";

  switch (format) {
    case "SPONSORED_CARD":
      if (!(shared.imageUrl || "").trim() && !(shared.ctaUrl || "").trim()) {
        return "Sponsored card needs an image or CTA link to go live";
      }
      return null;
    case "VIDEO": {
      const url = (c.videoUrl || "").trim();
      if (!url) return "Video ad needs a video URL in creative to go live";
      return null;
    }
    case "CAROUSEL": {
      const tiles = Array.isArray(c.tiles) ? c.tiles : [];
      const ok = tiles.filter((t) => ((t.title || t.name || "").trim().length > 0));
      if (ok.length < 2) return "Carousel needs at least 2 tiles with titles to go live";
      return null;
    }
    case "LOCAL_BUSINESS": {
      const phone = (c.phone || "").trim();
      const wa = (c.whatsapp || "").trim();
      const maps = (c.mapsUrl || "").trim();
      const cta = (shared.ctaUrl || "").trim();
      if (!phone && !wa && !maps && !cta) {
        return "Local business needs phone, WhatsApp, maps URL, or CTA link to go live";
      }
      return null;
    }
    case "LEAD_FORM": {
      const fields = Array.isArray(c.fields) ? c.fields.map(String).filter(Boolean) : [];
      if (fields.length < 1) return "Lead form needs at least one field (e.g. name, phone) to go live";
      return null;
    }
    default:
      return `Unknown format ${format}`;
  }
}

export const ALL_FEED_AD_FORMATS: AdFormat[] = [
  "SPONSORED_CARD",
  "VIDEO",
  "CAROUSEL",
  "LOCAL_BUSINESS",
  "LEAD_FORM",
];
