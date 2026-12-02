import path from "path";
import { existsSync, readFileSync, writeFileSync } from "fs";
import { access } from "fs/promises";
import sharp from "sharp";
import { putObject, publicUrl } from "../media-storage";
import { safeFetch } from "../safe-fetch";
import { bunnyAssetKey, type MediaGeo } from "./asset-key";

/** CDN / storage object key for the rectangular news-card fallback. */
export const BRAND_OBJECT_KEY = "brand/infacts-brand-cover.webp";
/** Local committed cover used as news-card fallback source of truth. */
export const BRAND_COVER_LOCAL = "public/brand/infacts-brand-cover.webp";
const W = 1200;
const H = 675;

export type ImageOrigin = "SOURCE" | "BRAND_PLACEHOLDER" | null;

type ImageMeta = {
  heroUrl: string | null;
  objectKey: string | null;
  imageOrigin: ImageOrigin;
  sourceUrl: string | null;
  license: string | null;
  attribution: string | null;
};

/** Process-lifetime cache so we don't regenerate/re-upload every story. */
let brandPlaceholderCache: ImageMeta | null = null;

const FETCH_UA =
  "Mozilla/5.0 (compatible; InfactsBot/1.0; +https://desk.infacts.net) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

async function fetchBytes(url: string) {
  let referer = "https://www.oneindia.com/";
  try {
    referer = new URL(url).origin + "/";
  } catch {
    /* keep default */
  }
  const res = await safeFetch(url, {
    headers: {
      accept: "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
      "user-agent": FETCH_UA,
      referer,
    },
    timeoutMs: 15_000,
  });
  if (!res.ok) throw new Error(`Image fetch failed (${res.status})`);
  const contentType = res.headers.get("content-type") || "image/jpeg";
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > 12 * 1024 * 1024) throw new Error("Image too large");
  return { buf, contentType };
}

async function uploadNormalized(buf: Buffer, geo?: MediaGeo | null) {
  const out = await sharp(buf).resize(W, H, { fit: "cover", position: "attention" }).webp({ quality: 82 }).toBuffer();
  const key = bunnyAssetKey(new Date(), "webp", geo);
  const stored = await putObject(key, out, "image/webp");
  return { key, url: stored.url };
}

async function trySourceImage(url: string | null | undefined, geo?: MediaGeo | null): Promise<ImageMeta> {
  if (!url) {
    return { heroUrl: null, objectKey: null, imageOrigin: null, sourceUrl: null, license: null, attribution: null };
  }
  const { buf } = await fetchBytes(url);
  const probe = await sharp(buf).metadata();
  if (!probe.width || !probe.height || probe.width < 300 || probe.height < 180) throw new Error("Image too small");
  const stored = await uploadNormalized(buf, geo);
  return {
    heroUrl: stored.url,
    objectKey: stored.key,
    imageOrigin: "SOURCE",
    sourceUrl: url,
    license: null,
    attribution: null,
  };
}

async function extractOgImage(articleUrl: string) {
  try {
    const res = await safeFetch(articleUrl, {
      headers: {
        accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
        "user-agent": FETCH_UA,
        "accept-language": "en,hi,te,ta,kn;q=0.8",
      },
      timeoutMs: 12_000,
    });
    if (!res.ok) return null;
    const html = (await res.text()).slice(0, 500_000);
    const m =
      html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) ||
      html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i);
    return m?.[1] ?? null;
  } catch {
    return null;
  }
}

function brandAsset(...parts: string[]) {
  return path.resolve(process.cwd(), "public/brand", ...parts);
}

/** Knock out near-black (or near-white) plate so assets sit on the brand gradient. */
async function knockOutPlate(file: string, targetWidth: number, plate: "black" | "white") {
  const resized = await sharp(file)
    .resize({ width: targetWidth, withoutEnlargement: true })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const { data, info } = resized;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i]!;
    const g = data[i + 1]!;
    const b = data[i + 2]!;
    const hit = plate === "white" ? r > 245 && g > 245 && b > 245 : r < 14 && g < 14 && b < 14;
    if (hit) data[i + 3] = 0;
  }

  return sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } })
    .png()
    .toBuffer({ resolveWithObject: true });
}

/** 1200×675 Infacts brand card — deep brand gradient + mark + light wordmark. */
export async function buildInfactsPlaceholder(force = false): Promise<Buffer> {
  const markFile = brandAsset("infacts-mark.png");
  const wordFile = brandAsset("infacts-wordmark-light.png");
  await access(markFile);
  await access(wordFile);

  const markW = Math.round(W * 0.22);
  const wordW = Math.round(W * 0.38);
  const mark = await knockOutPlate(markFile, markW, "black");
  const word = await knockOutPlate(wordFile, wordW, "black");

  const gap = 28;
  const stackH = mark.info.height + gap + word.info.height;
  const markLeft = Math.round((W - mark.info.width) / 2);
  const wordLeft = Math.round((W - word.info.width) / 2);
  const markTop = Math.round((H - stackH) / 2);
  const wordTop = markTop + mark.info.height + gap;

  // Soft diagonal + grain via SVG overlay on brand-deep → near-ink gradient.
  const backdrop = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
      <defs>
        <linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#A62916"/>
          <stop offset="55%" stop-color="#8F2211"/>
          <stop offset="100%" stop-color="#3A120C"/>
        </linearGradient>
        <linearGradient id="diag" x1="0%" y1="100%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="#ffffff" stop-opacity="0"/>
          <stop offset="50%" stop-color="#ffffff" stop-opacity="0.06"/>
          <stop offset="100%" stop-color="#000000" stop-opacity="0.18"/>
        </linearGradient>
        <filter id="grain">
          <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" stitchTiles="stitch"/>
          <feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 0.07 0"/>
        </filter>
      </defs>
      <rect width="${W}" height="${H}" fill="url(#g)"/>
      <rect width="${W}" height="${H}" fill="url(#diag)"/>
      <rect width="${W}" height="${H}" filter="url(#grain)" opacity="0.55"/>
    </svg>`
  );

  void force; // reserved for rebuild callers; generation is cheap relative to upload

  return sharp(backdrop)
    .composite([
      { input: mark.data, left: markLeft, top: markTop },
      { input: word.data, left: wordLeft, top: wordTop },
    ])
    .webp({ quality: 82 })
    .toBuffer();
}

async function ensureBrandPlaceholder(force = false): Promise<ImageMeta> {
  if (!force && brandPlaceholderCache?.heroUrl) return brandPlaceholderCache;

  const localPath = path.resolve(process.cwd(), BRAND_COVER_LOCAL);
  let buf: Buffer;
  if (!force && existsSync(localPath)) {
    // Prefer the committed rectangular cover in the repo.
    buf = readFileSync(localPath);
  } else {
    buf = await buildInfactsPlaceholder(true);
    try {
      writeFileSync(localPath, buf);
    } catch {
      /* non-fatal if public/ is read-only on some hosts */
    }
  }

  const stored = await putObject(BRAND_OBJECT_KEY, buf, "image/webp");
  brandPlaceholderCache = {
    heroUrl: stored.url || publicUrl(BRAND_OBJECT_KEY),
    objectKey: BRAND_OBJECT_KEY,
    imageOrigin: "BRAND_PLACEHOLDER",
    sourceUrl: null,
    license: null,
    attribution: "Infacts",
  };
  return brandPlaceholderCache;
}

export async function resolveStoryImage(input: {
  sourceImageUrl?: string | null;
  sourceUrl?: string | null;
  allowFallback?: boolean;
  forceBrandRebuild?: boolean;
  /** Geo folders for SOURCE uploads (brand cover stays brand/…). */
  geo?: MediaGeo | null;
}) {
  const geo = input.geo ?? null;
  let lastTried: string | null = input.sourceImageUrl ?? null;

  // 1) RSS / media:content URL
  if (input.sourceImageUrl) {
    try {
      return await trySourceImage(input.sourceImageUrl, geo);
    } catch {
      lastTried = input.sourceImageUrl;
    }
  }

  // 2) og:image from article — also when RSS image download failed
  if (input.sourceUrl) {
    const og = await extractOgImage(input.sourceUrl);
    if (og && og !== input.sourceImageUrl) {
      try {
        return await trySourceImage(og, geo);
      } catch {
        lastTried = og;
      }
    } else if (!input.sourceImageUrl && og) {
      try {
        return await trySourceImage(og, geo);
      } catch {
        lastTried = og;
      }
    }
  }

  if (!input.allowFallback) {
    return { heroUrl: null, objectKey: null, imageOrigin: null, sourceUrl: lastTried, license: null, attribution: null };
  }

  // Do not bake brand cover into heroUrl — readers show the local/CDN brand
  // cover only when the main image is slow or unavailable (missing/error).
  void input.forceBrandRebuild;
  try {
    await ensureBrandPlaceholder(false);
  } catch {
    /* asset ensure is best-effort; clients still have local brand cover */
  }
  return {
    heroUrl: null,
    objectKey: null,
    imageOrigin: "BRAND_PLACEHOLDER",
    sourceUrl: lastTried,
    license: null,
    attribution: "Infacts",
  };
}

/** True when DB/API points at the Infacts brand cover rather than a real photo. */
export function isBrandCoverUrl(url: string | null | undefined): boolean {
  const u = (url || "").trim().toLowerCase();
  if (!u) return false;
  return u.includes("infacts-brand-cover") || u.includes(`/${BRAND_OBJECT_KEY}`);
}

/** Reader/share hero: real photo only — brand cover is a client-side fallback. */
export function readerHeroUrl(
  heroUrl: string | null | undefined,
  imageOrigin?: string | null
): string | null {
  if (imageOrigin === "BRAND_PLACEHOLDER" || isBrandCoverUrl(heroUrl)) return null;
  return heroUrl?.trim() || null;
}
