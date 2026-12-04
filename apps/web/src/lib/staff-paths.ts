/** Obscure staff sign-in path (not linked from the public desk landing). */
export const STAFF_LOGIN_PATH = "/workspace/enter";

/** Desk console page base (browser URLs). APIs stay under /api/v1/admin. */
export const DESK_BASE = "/desk";

const LEGACY_ADMIN_BASE = "/admin";

function stripQueryHash(path: string) {
  return path.split("?")[0]?.split("#")[0] || DESK_BASE;
}

/** Map a legacy /admin path onto /desk. */
export function rewriteLegacyAdminPath(path: string): string {
  if (path === LEGACY_ADMIN_BASE) return DESK_BASE;
  if (path.startsWith(`${LEGACY_ADMIN_BASE}/`)) {
    return `${DESK_BASE}${path.slice(LEGACY_ADMIN_BASE.length)}`;
  }
  return path;
}

/**
 * Allow only same-origin relative desk paths for post-login redirects.
 * Blocks //evil, /\evil, protocol-relative, and non-desk destinations.
 * Legacy `/admin` next params are rewritten to `/desk`.
 */
export function sanitizeDeskNext(next: string | null | undefined): string {
  if (!next) return DESK_BASE;
  let path = String(next).trim();
  try {
    path = decodeURIComponent(path);
  } catch {
    return DESK_BASE;
  }
  path = path.replace(/\\/g, "/");
  if (!path.startsWith("/") || path.startsWith("//")) return DESK_BASE;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(path)) return DESK_BASE; // scheme
  if (path.includes("@")) return DESK_BASE;

  const clean = stripQueryHash(path);
  if (clean === DESK_BASE || clean.startsWith(`${DESK_BASE}/`)) return clean;
  if (clean === LEGACY_ADMIN_BASE || clean.startsWith(`${LEGACY_ADMIN_BASE}/`)) {
    return rewriteLegacyAdminPath(clean);
  }
  return DESK_BASE;
}

/** @deprecated Use sanitizeDeskNext */
export const sanitizeAdminNext = sanitizeDeskNext;

/** Build sign-in URL, optionally with a post-login next path. */
export function staffLoginHref(next?: string) {
  const safe = sanitizeDeskNext(next);
  if (safe === DESK_BASE) return STAFF_LOGIN_PATH;
  const q = new URLSearchParams({ next: safe });
  return `${STAFF_LOGIN_PATH}?${q.toString()}`;
}
