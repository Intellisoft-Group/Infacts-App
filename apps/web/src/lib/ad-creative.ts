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

/** Merge flat Desk edit fields into creative JSON (client + server safe). */
export function foldCreativeFromBody(
  format: string,
  body: Record<string, unknown>,
  existingCreative?: unknown,
): Record<string, unknown> | undefined {
  const base = { ...asCreative(existingCreative) } as Record<string, unknown>;
  const has =
    body.videoUrl !== undefined ||
    body.durationSec !== undefined ||
    body.phone !== undefined ||
    body.whatsapp !== undefined ||
    body.mapsUrl !== undefined ||
    body.hours !== undefined ||
    body.leadFields !== undefined ||
    body.consentText !== undefined ||
    body.thankYou !== undefined ||
    body.tiles !== undefined ||
    body.creative !== undefined;

  if (body.creative !== undefined) {
    const c = body.creative;
    if (c && typeof c === "object" && !Array.isArray(c)) {
      Object.assign(base, c as Record<string, unknown>);
    }
  }

  switch (format) {
    case "VIDEO":
      if (body.videoUrl !== undefined) base.videoUrl = String(body.videoUrl || "").trim() || undefined;
      if (body.durationSec !== undefined) {
        const n = Number(body.durationSec);
        base.durationSec = Number.isFinite(n) && n > 0 ? n : undefined;
      }
      if (body.imageUrl !== undefined) {
        const poster = String(body.imageUrl || "").trim();
        if (poster) base.posterUrl = poster;
      }
      break;
    case "CAROUSEL":
      if (body.tiles !== undefined) {
        let tiles: unknown = body.tiles;
        if (typeof tiles === "string") {
          try {
            tiles = JSON.parse(tiles);
          } catch {
            tiles = [];
          }
        }
        base.tiles = Array.isArray(tiles) ? tiles : [];
      }
      break;
    case "LOCAL_BUSINESS":
      if (body.phone !== undefined) base.phone = String(body.phone || "").trim() || undefined;
      if (body.whatsapp !== undefined) base.whatsapp = String(body.whatsapp || "").trim() || undefined;
      if (body.mapsUrl !== undefined) base.mapsUrl = String(body.mapsUrl || "").trim() || undefined;
      if (body.hours !== undefined) base.hours = String(body.hours || "").trim() || undefined;
      break;
    case "LEAD_FORM":
      if (body.leadFields !== undefined) {
        const raw = String(body.leadFields || "");
        base.fields = raw
          .split(",")
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean);
      }
      if (body.consentText !== undefined) {
        base.consentText = String(body.consentText || "").trim() || undefined;
      }
      if (body.thankYou !== undefined) {
        base.thankYou = String(body.thankYou || "").trim() || undefined;
      }
      break;
    default:
      break;
  }

  if (!has && Object.keys(base).length === 0) return undefined;
  return base;
}

/** Flatten creative onto a campaign row for Desk edit forms. */
export function flattenCampaignForEdit(row: Record<string, unknown>): Record<string, unknown> {
  const c = asCreative(row.creative);
  return {
    ...row,
    videoUrl: c.videoUrl ?? "",
    durationSec: c.durationSec != null ? String(c.durationSec) : "",
    phone: c.phone ?? "",
    whatsapp: c.whatsapp ?? "",
    mapsUrl: c.mapsUrl ?? "",
    hours: c.hours ?? "",
    leadFields: Array.isArray(c.fields) ? c.fields.join(",") : "name,phone",
    consentText: c.consentText ?? "",
    thankYou: c.thankYou ?? "",
    tiles: Array.isArray(c.tiles) ? c.tiles : [],
  };
}
