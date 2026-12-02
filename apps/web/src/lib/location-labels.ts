/**
 * Canonical LocationLevel for API clients.
 * Legacy DBs / responses may still say TOWN — always emit LOCALITY.
 */
export function normalizeLocationLevel(level: string | null | undefined): string {
  const u = (level || "").toUpperCase();
  if (u === "TOWN") return "LOCALITY";
  return u || level || "";
}

const PIN_SUFFIX = /\s*[-–—,]?\s*\d{6}\s*$/;

function stripPinLabel(name: string) {
  let s = name.trim();
  s = s.replace(PIN_SUFFIX, "").trim();
  // Drop trailing " - PIN" / breadcrumb junk if present.
  s = s.replace(/\s*[-–—]\s*\d{6}\s*$/, "").trim();
  return s;
}

type PlacePinNode = {
  name: string;
  level: string;
  parent?: PlacePinNode | null;
};

/**
 * Compact feed-card pin: town · district (no PIN). STATE/DISTRICT → name only.
 */
export function cardPlacePin(loc: PlacePinNode | null | undefined): string | null {
  if (!loc?.name) return null;
  const name = stripPinLabel(loc.name);
  if (!name) return null;
  const level = normalizeLocationLevel(loc.level);
  if (level === "STATE" || level === "DISTRICT" || level === "NATIONAL") return name;

  let parent: PlacePinNode | null | undefined = loc.parent;
  let district: string | null = null;
  let state: string | null = null;
  while (parent) {
    const pl = normalizeLocationLevel(parent.level);
    const pn = stripPinLabel(parent.name);
    if (pl === "DISTRICT" && pn) district = pn;
    if (pl === "STATE" && pn) state = pn;
    parent = parent.parent;
  }
  if (district && district.toLowerCase() !== name.toLowerCase()) {
    return `${name} · ${district}`;
  }
  if (state && state.toLowerCase() !== name.toLowerCase()) {
    return `${name} · ${state}`;
  }
  return name;
}

/** User-facing labels for LocationLevel (API still uses LOCALITY, not "Town"). */
export function levelLabel(level: string | null | undefined): string {
  switch (normalizeLocationLevel(level)) {
    case "STATE":
      return "State";
    case "DISTRICT":
      return "District";
    case "MANDAL":
      return "Mandal";
    case "LOCALITY":
      return "Town/Village";
    case "PINCODE":
      return "PIN";
    default:
      return level || "Place";
  }
}

/** Hierarchy breadcrumb copy for docs/UI. */
export const NEWS_PLACE_HIERARCHY = "State › District › Mandal › Town/Village";
