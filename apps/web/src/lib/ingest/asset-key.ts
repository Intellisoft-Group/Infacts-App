import { randomBytes } from "crypto";

const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

export type MediaGeo = {
  /** Full country name slug, e.g. india */
  country?: string;
  state?: string | null;
  district?: string | null;
  /** Force national / unassigned buckets */
  bucket?: "national" | "unassigned" | null;
};

function encodeTime(time: number, len: number) {
  let out = "";
  let t = time;
  for (let i = len - 1; i >= 0; i--) {
    out = ALPHABET[t % 32] + out;
    t = Math.floor(t / 32);
  }
  return out;
}

function encodeRandom(len: number) {
  const buf = randomBytes(len);
  let out = "";
  for (let i = 0; i < len; i++) out += ALPHABET[buf[i]! % 32];
  return out;
}

export function newUlid(now = new Date()) {
  return `${encodeTime(now.getTime(), 10)}${encodeRandom(16)}`;
}

/** Full place name → URL-safe folder segment (keeps hyphens between words). */
export function slugifyPathSegment(name: string): string {
  const s = name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-");
  return s.slice(0, 80) || "unknown";
}

/**
 * Bunny layout:
 *   media/india/{national|unassigned|state/district}/yyyy/mm/dd/{ulid}.ext
 * Brand covers: brand/infacts-brand-cover.webp
 * KYC:          kyc/{userId}/{purpose}-{ulid}.ext  (one folder per person)
 */
export function bunnyAssetKey(now = new Date(), ext = "webp", geo?: MediaGeo | null) {
  const yyyy = now.getUTCFullYear();
  const mm = String(now.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(now.getUTCDate()).padStart(2, "0");
  const cleanExt = ext.replace(/^\./, "");
  const file = `${newUlid(now)}.${cleanExt}`;
  const country = slugifyPathSegment(geo?.country || "india");

  if (!geo || geo.bucket === "unassigned" || (!geo.state && !geo.district && geo.bucket !== "national")) {
    return `media/${country}/unassigned/${yyyy}/${mm}/${dd}/${file}`;
  }
  if (geo.bucket === "national") return `media/${country}/national/${yyyy}/${mm}/${dd}/${file}`;

  const state = geo.state ? slugifyPathSegment(geo.state) : null;
  const district = geo.district ? slugifyPathSegment(geo.district) : null;
  if (state && district) return `media/${country}/${state}/${district}/${yyyy}/${mm}/${dd}/${file}`;
  if (state) return `media/${country}/${state}/${yyyy}/${mm}/${dd}/${file}`;
  return `media/${country}/unassigned/${yyyy}/${mm}/${dd}/${file}`;
}

/**
 * Contributor KYC images — one folder per person under `kyc/`, never mixed.
 * Example: kyc/clxyzabc123/kyc-front-01H….jpg
 */
export function bunnyKycAssetKey(opts: {
  userId: string;
  purpose?: string | null;
  now?: Date;
  ext?: string;
}) {
  const now = opts.now ?? new Date();
  const cleanExt = (opts.ext || "jpg").replace(/^\./, "");
  // Keep the raw user id as the folder name (cuid/uuid-safe); never share folders.
  const userSeg =
    (opts.userId || "")
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, "")
      .slice(0, 64) || "unknown";
  const purposeSeg = slugifyPathSegment(opts.purpose || "kyc") || "kyc";
  return `kyc/${userSeg}/${purposeSeg}-${newUlid(now)}.${cleanExt}`;
}
