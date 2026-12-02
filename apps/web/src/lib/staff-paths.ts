/** Obscure staff sign-in path (not linked from the public desk landing). */
export const STAFF_LOGIN_PATH = "/workspace/enter";

/**
 * Allow only same-origin relative admin paths for post-login redirects.
 * Blocks //evil, /\evil, protocol-relative, and non-/admin destinations.
 */
export function sanitizeAdminNext(next: string | null | undefined): string {
  if (!next) return "/admin";
  let path = String(next).trim();
  try {
    path = decodeURIComponent(path);
  } catch {
    return "/admin";
  }
  path = path.replace(/\\/g, "/");
  if (!path.startsWith("/") || path.startsWith("//")) return "/admin";
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(path)) return "/admin"; // scheme
  if (path.includes("@")) return "/admin";
  // Desk post-login destinations only
  if (path === "/admin" || path.startsWith("/admin/")) {
    return path.split("?")[0]?.split("#")[0] || "/admin";
  }
  return "/admin";
}

/** Build sign-in URL, optionally with a post-login next path. */
export function staffLoginHref(next?: string) {
  const safe = sanitizeAdminNext(next);
  if (safe === "/admin") return STAFF_LOGIN_PATH;
  const q = new URLSearchParams({ next: safe });
  return `${STAFF_LOGIN_PATH}?${q.toString()}`;
}
