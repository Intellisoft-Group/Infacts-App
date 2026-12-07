/** Reader install / active rules for Desk App users. */

export const ONLINE_WINDOW_MS = 60_000;
export const ACTIVE_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

export type ActivityStatus = "online" | "active" | "inactive" | "not_installed";

export function onlineCutoff(now = new Date()) {
  return new Date(now.getTime() - ONLINE_WINDOW_MS);
}

export function activeCutoff(now = new Date()) {
  return new Date(now.getTime() - ACTIVE_WINDOW_MS);
}

export function deriveActivityStatus(opts: {
  tokenCount: number;
  lastSeenAt: Date | string | null | undefined;
  onlineNow: boolean;
  now?: Date;
}): ActivityStatus {
  if (opts.tokenCount <= 0) return "not_installed";
  if (opts.onlineNow) return "online";
  const seen = opts.lastSeenAt ? new Date(opts.lastSeenAt).getTime() : 0;
  if (seen >= activeCutoff(opts.now).getTime()) return "active";
  return "inactive";
}
