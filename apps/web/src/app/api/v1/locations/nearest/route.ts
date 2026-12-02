import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { ApiError, wrap } from "@/lib/http";
import {
  haversineKm,
  isNearPlaceName,
  normalizePlaceKey,
  preferTownDisplayName,
} from "@/lib/locations";
import { normalizeLocationLevel } from "@/lib/location-labels";

export const dynamic = "force-dynamic";

const MAX_KM = 120;
const PIN_BOX_DEG = 0.05; // ~5 km — exact PIN-first pass
const BOX_STEPS = [1.0, 2.5, 5.0];
const INDIA = { latMin: 6.5, latMax: 37.5, lngMin: 68.0, lngMax: 97.5 };

type Crumb = {
  id: string;
  name: string;
  nameTe: string | null;
  nameHi: string | null;
  nameTa: string | null;
  level: string;
  postalCode?: string | null;
  parent?: unknown;
};

type LocLevel = "PINCODE" | "LOCALITY" | "MANDAL" | "DISTRICT";

type LocRow = {
  id: string;
  name: string;
  nameTe: string | null;
  nameHi: string | null;
  nameTa: string | null;
  level: string;
  parentId: string | null;
  lat: number | null;
  lng: number | null;
  postalCode: string | null;
  parent: Crumb | null;
};

/**
 * GET /locations/nearest?lat=&lng=
 * PIN-first within ~5 km for exact India Post pins, then LOCALITY / MANDAL / DISTRICT.
 */
export const GET = wrap(async (req) => {
  const sp = new URL(req.url).searchParams;
  const latRaw = sp.get("lat");
  const lngRaw = sp.get("lng");
  const lat = latRaw === null || latRaw.trim() === "" ? NaN : Number(latRaw);
  const lng = lngRaw === null || lngRaw.trim() === "" ? NaN : Number(lngRaw);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    throw new ApiError("Valid lat and lng required", 422);
  }

  const inIndia =
    lat >= INDIA.latMin && lat <= INDIA.latMax && lng >= INDIA.lngMin && lng <= INDIA.lngMax;

  const crumb = {
    id: true,
    name: true,
    nameTe: true,
    nameHi: true,
    nameTa: true,
    level: true,
    postalCode: true,
  } as const;

  async function load(levels: LocLevel[], boxDeg: number, take = 400): Promise<LocRow[]> {
    const box = {
      lat: { gte: lat - boxDeg, lte: lat + boxDeg },
      lng: { gte: lng - boxDeg, lte: lng + boxDeg },
    };
    try {
      return (await prisma.location.findMany({
        where: {
          level: { in: levels },
          lat: { not: null, ...box.lat },
          lng: { not: null, ...box.lng },
        },
        take,
        select: {
          id: true,
          name: true,
          nameTe: true,
          nameHi: true,
          nameTa: true,
          level: true,
          parentId: true,
          lat: true,
          lng: true,
          postalCode: true,
          parent: {
            select: {
              ...crumb,
              parent: { select: { ...crumb, parent: { select: crumb } } },
            },
          },
        },
      })) as LocRow[];
    } catch (e) {
      if (levels.includes("PINCODE")) {
        const fallback = levels.filter((l) => l !== "PINCODE") as LocLevel[];
        if (fallback.length === 0) return [];
        return load(fallback, boxDeg, take);
      }
      throw e;
    }
  }

  function pickBest(rows: LocRow[], maxKm: number, boost: (level: string) => number) {
    let best: LocRow | null = null;
    let bestScore = Infinity;
    let bestKm = Infinity;
    for (const t of rows) {
      if (t.lat == null || t.lng == null) continue;
      const km = haversineKm(lat, lng, t.lat, t.lng);
      if (km > maxKm) continue;
      const score = km + boost(t.level);
      if (score < bestScore) {
        best = t;
        bestScore = score;
        bestKm = km;
      }
    }
    return { best, bestKm };
  }

  // 1) Prefer nearby LOCALITY (town/village) first (tighter take after directory dedupe).
  let best: LocRow | null = null;
  let bestKm = Infinity;
  let nearTowns: LocRow[] = [];

  for (const boxDeg of BOX_STEPS) {
    const towns = await load(["LOCALITY"], boxDeg, 300);
    nearTowns = towns;
    const levelBoost = (level: string) => (normalizeLocationLevel(level) === "LOCALITY" ? 0 : 2);
    ({ best, bestKm } = pickBest(towns, MAX_KM, levelBoost));
    if (best) break;
  }

  // 2) Exact PIN within ~5 km if no town
  if (!best) {
    const pinRows = await load(["PINCODE"], PIN_BOX_DEG, 150);
    ({ best, bestKm } = pickBest(pinRows, 8, () => 0));
  }

  // 3) Progressive PIN / MANDAL / DISTRICT
  if (!best) {
    for (const boxDeg of BOX_STEPS) {
      let candidates = await load(["PINCODE"], boxDeg, 200);
      if (candidates.length < 5) {
        candidates = await load(["LOCALITY", "MANDAL"], boxDeg, 300);
      }
      if (candidates.length < 3) {
        candidates = await load(["LOCALITY", "MANDAL", "DISTRICT"], boxDeg, 300);
      }
      const levelBoost = (level: string) => {
        const lv = normalizeLocationLevel(level);
        return lv === "PINCODE" ? 0 : lv === "LOCALITY" ? 0.05 : lv === "MANDAL" ? 0.35 : lv === "DISTRICT" ? 0.9 : 2;
      };
      ({ best, bestKm } = pickBest(candidates, MAX_KM, levelBoost));
      if (best) break;
    }
  }

  if (!best) {
    throw new ApiError(
      inIndia
        ? "No nearby place in our directory. Search for your town/village or PIN."
        : "Infacts covers places in India. Move the map location to India, or search for your town/village.",
      404,
    );
  }

  // PINCODE is search/GPS lookup only — always resolve to a news place (LOCALITY → … → STATE).
  let resolveId = best.id;
  let displayName = best.name;
  let postalCode = best.postalCode;
  let resolveLevel = normalizeLocationLevel(best.level);
  if (resolveLevel === "PINCODE") {
    postalCode = best.postalCode ?? (/^\d{6}$/.test(best.name) ? best.name : null);
    let p = best.parent as Crumb | null | undefined;
    while (p) {
      const pl = normalizeLocationLevel(p.level);
      if (pl === "LOCALITY" || pl === "MANDAL" || pl === "DISTRICT" || pl === "STATE") {
        resolveId = p.id;
        displayName = p.name;
        resolveLevel = pl;
        break;
      }
      p = p.parent as typeof p;
    }
  } else if (resolveLevel === "LOCALITY" && nearTowns.length) {
    // Collapse spelling variants within ~3 km onto the preferred display name/id.
    const key = normalizePlaceKey(best.name);
    const variants = nearTowns.filter((t) => {
      if (t.id === best!.id || t.lat == null || t.lng == null) return false;
      const km = haversineKm(lat, lng, t.lat, t.lng);
      if (km > Math.min(3, bestKm + 1.5)) return false;
      return isNearPlaceName(normalizePlaceKey(t.name), key);
    });
    let canonicalName = best.name;
    let canonicalId = best.id;
    for (const v of variants) {
      if (preferTownDisplayName(v.name, canonicalName) === v.name) {
        canonicalName = v.name;
        canonicalId = v.id;
      }
    }
    resolveId = canonicalId;
    displayName = canonicalName;
  }

  const crumbs: Omit<Crumb, "parent">[] = [];
  let p = best.parent as Crumb | null | undefined;
  while (p) {
    const { parent, ...rest } = p;
    crumbs.unshift(rest);
    p = parent as typeof p;
  }

  const shortLabel =
    postalCode && !displayName.includes(postalCode)
      ? `${displayName} - ${postalCode}`
      : displayName;

  const pathTail = postalCode && !displayName.includes(postalCode) ? `${displayName} ${postalCode}` : displayName;
  const path = [...crumbs.map((c) => c.name), pathTail].join(" › ");

  const { parent: _p, lat: tLat, lng: tLng, ...rest } = best;
  return json({
    item: {
      ...rest,
      id: resolveId,
      name: displayName,
      level: normalizeLocationLevel(resolveLevel),
      postalCode,
      shortLabel,
      lat: tLat,
      lng: tLng,
      distanceKm: Math.round(bestKm * 10) / 10,
      breadcrumb: crumbs,
      path,
    },
  });
});
