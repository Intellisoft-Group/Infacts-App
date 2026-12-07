import type { AdFormat } from "@prisma/client";

export type CarouselTile = {
  title?: string;
  name?: string;
  imageUrl?: string;
  price?: string;
  url?: string;
};

export type LeadFieldDef = {
  key: string;
  label: string;
  required?: boolean;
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
  /** Lead form collect fields — strings (legacy) or { key, label, required }. */
  fields?: Array<string | LeadFieldDef>;
  consentText?: string;
  thankYou?: string;
};

export const LEAD_FIELD_PRESETS: LeadFieldDef[] = [
  { key: "name", label: "Full name", required: true },
  { key: "phone", label: "Mobile number", required: true },
  { key: "email", label: "Email" },
  { key: "city", label: "City" },
  { key: "pincode", label: "PIN code" },
  { key: "company", label: "Company / shop" },
  { key: "whatsapp", label: "WhatsApp number" },
  { key: "message", label: "Message" },
];

const PRESET_LABEL: Record<string, string> = Object.fromEntries(
  LEAD_FIELD_PRESETS.map((p) => [p.key, p.label]),
);

export function slugLeadKey(label: string): string {
  const s = label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 32);
  return s || "field";
}

/** Normalize creative.fields (legacy string[] or rich defs) into LeadFieldDef[]. */
export function normalizeLeadFields(raw: unknown): LeadFieldDef[] {
  if (!Array.isArray(raw)) return [];
  const out: LeadFieldDef[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    let key = "";
    let label = "";
    let required = false;
    if (typeof item === "string") {
      key = item.trim().toLowerCase().replace(/[^a-z0-9_]+/g, "_");
      label = PRESET_LABEL[key] || key.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
    } else if (item && typeof item === "object" && !Array.isArray(item)) {
      const o = item as Record<string, unknown>;
      key = String(o.key ?? o.id ?? o.name ?? "")
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_]+/g, "_");
      label = String(o.label ?? o.title ?? PRESET_LABEL[key] ?? key).trim();
      required = o.required === true || o.required === "true";
    }
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({
      key,
      label: label || PRESET_LABEL[key] || key,
      ...(required ? { required: true } : {}),
    });
    if (out.length >= 8) break;
  }
  return out;
}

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
      const fields = normalizeLeadFields(c.fields);
      if (fields.length < 1) return "Lead form needs at least one field to collect (e.g. name, phone)";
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

const VIDEO_KEYS = ["videoUrl", "durationSec", "posterUrl"] as const;
const CAROUSEL_KEYS = ["tiles"] as const;
const LOCAL_KEYS = ["phone", "whatsapp", "mapsUrl", "hours"] as const;
const LEAD_KEYS = ["fields", "consentText", "thankYou"] as const;

/** Drop creative keys that belong to other formats (avoids stale VIDEO→CARD residue). */
export function pruneCreativeForFormat(format: string, creative: Record<string, unknown>): Record<string, unknown> {
  const out = { ...creative };
  const drop = (keys: readonly string[]) => {
    for (const k of keys) delete out[k];
  };
  if (format !== "VIDEO") drop(VIDEO_KEYS);
  if (format !== "CAROUSEL") drop(CAROUSEL_KEYS);
  if (format !== "LOCAL_BUSINESS") drop(LOCAL_KEYS);
  if (format !== "LEAD_FORM") drop(LEAD_KEYS);
  return out;
}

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
    body.creative !== undefined ||
    body.format !== undefined;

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
        let raw: unknown = body.leadFields;
        if (typeof raw === "string") {
          raw = raw
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean);
        }
        base.fields = normalizeLeadFields(raw);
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

  const pruned = pruneCreativeForFormat(format, base);
  if (!has && Object.keys(pruned).length === 0) return undefined;
  return pruned;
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
    leadFields: normalizeLeadFields(c.fields).length
      ? normalizeLeadFields(c.fields)
      : [
          { key: "name", label: "Full name", required: true },
          { key: "phone", label: "Mobile number", required: true },
        ],
    consentText: c.consentText ?? "",
    thankYou: c.thankYou ?? "",
    tiles: Array.isArray(c.tiles) ? c.tiles : [],
  };
}
