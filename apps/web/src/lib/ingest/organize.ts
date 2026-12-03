import { prisma } from "../prisma";
import { extractPlaceHints } from "./extract-place-hints";
import { resolvePlaceHints } from "./place-resolve";

type OrganizeInput = {
  title: string;
  body: string;
  /** Raw article lead (pre-punchy) — scanned for city names. */
  placeTitle?: string;
  placeBody?: string;
  placeHints?: string[];
  primaryPlace?: string | null;
  nationalHint?: boolean;
  categoryHint?: string | null;
  defaultCategoryId?: string | null;
  defaultLocationId?: string | null;
  defaultReach?: "LOCAL" | "DISTRICT" | "STATE" | "NATIONAL";
  /** Article URL — used for publisher path hints (e.g. TV9 Telugu). */
  sourceUrl?: string | null;
};

function dedupeHints(hints: string[]): string[] {
  const out: string[] = [];
  for (const h of hints) {
    const t = h.trim();
    if (t.length < 2) continue;
    if (out.some((x) => x.toLowerCase() === t.toLowerCase())) continue;
    out.push(t);
  }
  return out;
}

/** Map common news-site URL paths → category slug / place / reach hints. */
export function pathHintsFromUrl(sourceUrl: string | null | undefined): {
  categorySlug?: string;
  placeHints: string[];
  nationalHint?: boolean;
  reach?: "LOCAL" | "DISTRICT" | "STATE" | "NATIONAL";
} {
  const placeHints: string[] = [];
  if (!sourceUrl) return { placeHints };
  let path = "";
  try {
    path = new URL(sourceUrl).pathname.toLowerCase();
  } catch {
    return { placeHints };
  }

  let categorySlug: string | undefined;
  let nationalHint: boolean | undefined;
  let reach: "LOCAL" | "DISTRICT" | "STATE" | "NATIONAL" | undefined;

  if (path.includes("/andhra-pradesh") || path.includes("/andhra_pradesh")) {
    placeHints.push("Andhra Pradesh");
    reach = "STATE";
    categorySlug = "politics";
  } else if (path.includes("/telangana")) {
    placeHints.push("Telangana");
    reach = "STATE";
    categorySlug = "politics";
  } else if (path.includes("/karnataka") || path.includes("/bengaluru") || path.includes("/bangalore")) {
    placeHints.push("Karnataka");
    if (path.includes("/bengaluru") || path.includes("/bangalore")) placeHints.push("Bengaluru");
    reach = "STATE";
    categorySlug = "politics";
  } else if (path.includes("/tamil-nadu") || path.includes("/tamilnadu") || path.includes("/chennai")) {
    placeHints.push("Tamil Nadu");
    if (path.includes("/chennai")) placeHints.push("Chennai");
    reach = "STATE";
    categorySlug = "politics";
  } else if (
    path.includes("/delhi") ||
    path.includes("/uttar-pradesh") ||
    path.includes("/uttar_pradesh") ||
    path.includes("/lucknow")
  ) {
    if (path.includes("/delhi")) placeHints.push("Delhi");
    else if (path.includes("/lucknow")) {
      placeHints.push("Uttar Pradesh");
      placeHints.push("Lucknow");
    } else placeHints.push("Uttar Pradesh");
    reach = "STATE";
    categorySlug = "politics";
  } else if (path.includes("/mumbai") || path.includes("/maharashtra")) {
    placeHints.push("Maharashtra");
    if (path.includes("/mumbai")) placeHints.push("Mumbai");
    reach = "STATE";
    categorySlug = "politics";
  } else if (path.includes("/sports") || path.includes("/cricket")) {
    categorySlug = "sports";
    nationalHint = true;
  } else if (path.includes("/business") || path.includes("/economy") || path.includes("/markets")) {
    categorySlug = "business";
    nationalHint = true;
  } else if (path.includes("/technology") || path.includes("/tech") || path.includes("/science")) {
    categorySlug = "technology";
    nationalHint = true;
  } else if (
    path.includes("/entertainment") ||
    path.includes("/tollywood") ||
    path.includes("/kollywood") ||
    path.includes("/sandalwood") ||
    path.includes("/cinema") ||
    path.includes("/movies")
  ) {
    categorySlug = "entertainment";
    nationalHint = true;
  } else if (path.includes("/lifestyle") || path.includes("/health") || path.includes("/career")) {
    categorySlug = "lifestyle";
    nationalHint = true;
  } else if (path.includes("/trending") || path.includes("/national") || path.includes("/world") || path.includes("/india")) {
    nationalHint = true;
  }

  return { categorySlug, placeHints, nationalHint, reach };
}

export async function organizeStory(input: OrganizeInput) {
  const cardText = `${input.title} ${input.body}`.toLowerCase();
  const placeTitle = (input.placeTitle || input.title || "").trim();
  const placeBody = (input.placeBody || input.body || "").trim();
  const placeScanText = `${placeTitle} ${placeBody} ${input.title} ${input.body}`.toLowerCase();
  const pathHints = pathHintsFromUrl(input.sourceUrl);

  let categoryId = input.defaultCategoryId ?? null;
  const categoryHint = (input.categoryHint || pathHints.categorySlug || "").toLowerCase();
  if (!categoryId) {
    const categories = await prisma.category.findMany({
      where: { active: true },
      select: { id: true, slug: true, nameEn: true, nameTe: true, nameHi: true, nameTa: true },
    });
    const cat =
      categories.find((c) => categoryHint && (c.slug === categoryHint || c.nameEn.toLowerCase() === categoryHint)) ||
      categories.find((c) =>
        [c.slug, c.nameEn, c.nameTe ?? "", c.nameHi ?? "", c.nameTa ?? ""].some((v) => v && cardText.includes(v.toLowerCase()))
      );
    categoryId = cat?.id ?? null;
  }

  const hints = dedupeHints([
    ...(input.primaryPlace ? [input.primaryPlace] : []),
    ...(input.placeHints ?? []),
    ...pathHints.placeHints,
  ]);
  const nationalHint = input.nationalHint || !!pathHints.nationalHint;

  // Always scan for cities — do not let URL state hints block locality extraction.
  if (input.defaultLocationId) {
    const { descendantIds } = await import("../locations");
    const ids = [input.defaultLocationId, ...(await descendantIds(input.defaultLocationId, 800))];
    const locations = await prisma.location.findMany({
      where: { id: { in: ids }, level: { in: ["LOCALITY", "DISTRICT", "STATE", "MANDAL"] } },
      select: { name: true, nameTe: true, nameHi: true, nameTa: true, nameKn: true },
    });
    for (const l of locations) {
      for (const alias of [l.name, l.nameTe, l.nameHi, l.nameTa, l.nameKn]) {
        if (alias && alias.length >= 3 && placeScanText.includes(alias.toLowerCase())) {
          hints.push(alias);
          break;
        }
      }
      if (hints.length >= 8) break;
    }
  }

  const seedHints = dedupeHints([
    ...(input.primaryPlace ? [input.primaryPlace] : []),
    ...(input.placeHints ?? []),
  ]);
  const extracted = await extractPlaceHints(
    placeTitle || input.title,
    (placeBody || input.body).slice(0, 8000),
    6,
    seedHints,
    input.defaultLocationId,
  );
  hints.push(...extracted);

  const mergedHints = dedupeHints(hints);

  // Soft national: try to resolve places even when URL looks national; only force NATIONAL if no match.
  const place = await resolvePlaceHints({
    hints: mergedHints,
    primaryPlace: input.primaryPlace,
    national: !!nationalHint && mergedHints.length === 0,
    feedLocationId: input.defaultLocationId,
  });

  // If national URL but we resolved a local/district place, keep that match.
  const resolvedLocal = !!place.locationId && place.reach !== "NATIONAL";

  if (nationalHint && !resolvedLocal && !place.locationId) {
    return {
      categoryId,
      locationId: null as string | null,
      reach: "NATIONAL" as const,
      confidence: Math.max(place.confidence, 0.85),
      matchedName: null as string | null,
      reason: "national_flag",
      ambiguous: false,
    };
  }

  // Do not stamp feed HQ when the article place is unknown — REVIEW or NATIONAL instead.
  const ambiguous = place.reason === "ambiguous_match" || place.reason === "unresolved_hints";
  const confidence = Math.max(place.confidence, categoryId ? 0.5 : 0.3);

  let reach = place.reach;
  let locationId = place.locationId;
  if (!locationId) {
    // Honest NATIONAL when no solid match (or national URL with no local hit).
    reach = "NATIONAL";
  }
  // Keep a strong local/district pin even when URL/Sarvam says national.
  const strongLocal = resolvedLocal && place.confidence >= 0.7;
  if (nationalHint && !strongLocal) {
    locationId = null;
    reach = "NATIONAL";
  }

  return {
    categoryId,
    locationId,
    reach,
    confidence,
    matchedName: place.matchedName,
    reason:
      !locationId && ambiguous
        ? place.reason
        : !locationId && nationalHint
          ? "national_flag"
          : place.reason,
    // Ambiguous or unresolved local hints → desk review (pipeline placeOk / IN_REVIEW).
    ambiguous: ambiguous || (!locationId && place.reason === "unresolved_hints"),
  };
}
