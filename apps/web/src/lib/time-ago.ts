/** Client-safe relative time (no server-only imports). */
export function timeAgo(d: Date | string) {
  const m = Math.max(0, Math.round((Date.now() - new Date(d).getTime()) / 60_000));
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hr ago`;
  return `${Math.round(h / 24)} d ago`;
}
