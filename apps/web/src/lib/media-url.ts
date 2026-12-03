/**
 * Normalize story/media URLs for browser display on desk + apps.
 * Storage API URLs are not public — rewrite to the Pull Zone CDN.
 */
export function publicMediaUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  let trimmed = url.trim();
  if (!trimmed) return null;

  const cdn = (process.env.BUNNY_CDN_URL || process.env.NEXT_PUBLIC_BUNNY_CDN_URL || "https://cdn.infacts.net").replace(
    /\/+$/,
    ""
  );
  const desk = (process.env.NEXT_PUBLIC_APP_URL || "https://desk.infacts.net").replace(/\/+$/, "");

  // Accidental Storage API URL → CDN (zone name is not part of the public path)
  const storage = trimmed.match(/^https?:\/\/(?:[a-z0-9-]+\.)?storage\.bunnycdn\.com\/[^/]+\/(.+)$/i);
  if (storage?.[1]) return `${cdn}/${storage[1].replace(/^\/+/, "")}`;

  // Bunny default pull hostname → prefer custom CDN if configured
  const bcdn = trimmed.match(/^https?:\/\/([a-z0-9-]+)\.b-cdn\.net\/(.+)$/i);
  if (bcdn?.[2] && cdn.includes("infacts.net")) return `${cdn}/${bcdn[2].replace(/^\/+/, "")}`;

  // Legacy local double-prefix: /media/media/india/... → /media/india/...
  if (trimmed.startsWith("/media/media/")) {
    trimmed = `/media/${trimmed.slice("/media/media/".length)}`;
  }
  // Absolute desk URL with the same mistake
  trimmed = trimmed.replace(/^(https?:\/\/[^/]+)\/media\/media\//i, "$1/media/");

  if (trimmed.startsWith("/")) return `${desk}${trimmed}`;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  // Bare object key — keep top-level folders (media/, kyc/, brand/) intact.
  const key = trimmed.replace(/^\/+/, "");
  if (key.startsWith("kyc/") || key.startsWith("brand/") || key.startsWith("media/")) {
    return `${cdn}/${key}`;
  }
  return `${cdn}/media/${key}`;
}
