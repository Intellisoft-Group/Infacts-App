import { LocationLevel, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { str, wrap } from "@/lib/http";
import { dedupePlaceRows, districtIdFromParents } from "@/lib/locations";
import { normalizeLocationLevel } from "@/lib/location-labels";

export const dynamic = "force-dynamic";

type Crumb = { id: string; name: string; nameTe: string | null; nameHi: string | null; level: string };

const crumbSelect = { id: true, name: true, nameTe: true, nameHi: true, level: true } as const;

const LEVELS = new Set<string>(Object.values(LocationLevel));

function mapItem(l: {
  id: string;
  name: string;
  nameTe: string | null;
  nameHi: string | null;
  level: string;
  parentId: string | null;
  postalCode?: string | null;
  parent?: (Crumb & { parent?: unknown }) | null;
}) {
  const crumbs: Crumb[] = [];
  let p = l.parent as (Crumb & { parent?: unknown }) | null | undefined;
  while (p) {
    const { parent, ...rest } = p;
    crumbs.unshift(rest);
    p = parent as typeof p;
  }
  const pin = l.postalCode ? ` ${l.postalCode}` : "";
  // PINCODE is lookup-only — clients should store newsPlaceId as the reader/story place.
  let newsPlaceId = l.id;
  const level = normalizeLocationLevel(l.level);
  if (level === "PINCODE") {
    let walk = l.parent as (Crumb & { parent?: unknown }) | null | undefined;
    while (walk) {
      const wl = normalizeLocationLevel(walk.level);
      if (wl === "LOCALITY" || wl === "MANDAL" || wl === "DISTRICT" || wl === "STATE") {
        newsPlaceId = walk.id;
        break;
      }
      walk = walk.parent as typeof walk;
    }
  }
  return {
    id: l.id,
    name: l.name,
    nameTe: l.nameTe,
    nameHi: l.nameHi,
    level,
    parentId: l.parentId,
    postalCode: l.postalCode ?? null,
    newsPlaceId,
    breadcrumb: crumbs.map((c) => ({ ...c, level: normalizeLocationLevel(c.level) })),
    path: [...crumbs.map((c) => c.name), `${l.name}${pin}`].join(" › "),
  };
}

/**
 * GET /locations → states; GET /locations?parentId=x → children.
 * Optional `level=` narrows browse/search (e.g. DISTRICT under a state, LOCALITY under a mandal).
 * GET /locations?q=text|digits → English name or PIN search, max 25.
 * Search results collapse spelling variants of the same town under one parent.
 *
 * Dense districts can have 10k+ towns — browse returns a capped page with `truncated`.
 * Use `q` + `parentId` to find the rest.
 */
export const GET = wrap(async (req) => {
  const sp = new URL(req.url).searchParams;
  const id = str(sp.get("id") ?? undefined, 60);
  const parentId = str(sp.get("parentId") ?? undefined, 60);
  const levelRaw = normalizeLocationLevel(str(sp.get("level") ?? undefined, 20) ?? undefined);
  const level = levelRaw && LEVELS.has(levelRaw) ? (levelRaw as LocationLevel) : undefined;
  const qRaw = str(sp.get("q") ?? undefined, 80);
  const q = qRaw?.trim() ?? "";

  if (id) {
    const row = await prisma.location.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        nameTe: true,
        nameHi: true,
        level: true,
        parentId: true,
        postalCode: true,
      },
    });
    return json({ items: row ? dedupePlaceRows([row]) : [], total: row ? 1 : 0 });
  }

  /** Browse/search scope: exact parent only (towns live under mandals). */
  const scopeWhere = (): Prisma.LocationWhereInput => (parentId ? { parentId } : {});

  if (!q) {
    const take = parentId ? (level === "LOCALITY" ? 800 : 500) : 50;
    const where: Prisma.LocationWhereInput = {
      parentId: parentId ?? null,
      ...(level
        ? { level }
        : parentId
          ? { level: { not: "PINCODE" } }
          : {}),
    };
    const [rows, total] = await Promise.all([
      prisma.location.findMany({
        where,
        orderBy: { name: "asc" },
        take,
        select: {
          id: true,
          name: true,
          nameTe: true,
          nameHi: true,
          level: true,
          parentId: true,
          postalCode: true,
        },
      }),
      prisma.location.count({ where }),
    ]);
    const items = dedupePlaceRows(rows);
    return json({ items, total, truncated: total > items.length });
  }

  const digits = q.replace(/\D/g, "");
  const compact = q.replace(/\s+/g, "");
  // PIN when the query is (mostly) digits — allow spaces like "523 334".
  const isPinQuery = /^\d{3,6}$/.test(digits) && /^\d[\d\s]*$/.test(q) && digits.length === compact.replace(/\D/g, "").length;

  if (isPinQuery) {
    const rows = await prisma.location.findMany({
      where: {
        AND: [
          {
            OR: [
              { postalCode: { startsWith: digits } },
              { level: "PINCODE", name: { startsWith: digits } },
            ],
          },
          scopeWhere(),
          ...(level ? [{ level } as Prisma.LocationWhereInput] : []),
        ],
      },
      take: 40,
      orderBy: [{ postalCode: "asc" }, { name: "asc" }],
      include: {
        parent: {
          select: { ...crumbSelect, parent: { select: { ...crumbSelect, parent: { select: crumbSelect } } } },
        },
      },
    });
    return json({
      items: dedupePlaceRows(rows).slice(0, 25).map((l) => mapItem(l)),
    });
  }

  if (q.length < 2) {
    return json({ items: [] });
  }

  // Match English / Telugu / Hindi names. Skip PINCODE rows — they duplicate towns.
  const where: Prisma.LocationWhereInput = {
    AND: [
      level ? { level } : { level: { not: "PINCODE" } },
      scopeWhere(),
      {
        OR: [
          { name: { contains: q, mode: "insensitive" } },
          { nameTe: { contains: q, mode: "insensitive" } },
          { nameHi: { contains: q, mode: "insensitive" } },
        ],
      },
    ],
  };

  const rows = await prisma.location.findMany({
    where,
    take: parentId ? 80 : 100,
    include: {
      parent: {
        select: { ...crumbSelect, parent: { select: { ...crumbSelect, parent: { select: crumbSelect } } } },
      },
    },
  });

  const qLower = q.toLowerCase();
  /** Match quality first, then hierarchy: LOCALITY → MANDAL → DISTRICT → STATE. */
  const levelRank = (lv: string) => {
    const n = normalizeLocationLevel(lv);
    if (n === "LOCALITY") return 0;
    if (n === "MANDAL") return 1;
    if (n === "DISTRICT") return 2;
    if (n === "STATE") return 3;
    return 4;
  };

  const scored = rows
    .map((l) => {
      const names = [l.name, l.nameTe, l.nameHi]
        .filter((n): n is string => !!n)
        .map((n) => n.toLowerCase());
      const matchQuality = names.some((n) => n.startsWith(qLower))
        ? 0
        : names.some((n) => n.includes(qLower))
          ? 1
          : 2;
      return { l, matchQuality, level: levelRank(l.level) };
    })
    .sort(
      (a, b) =>
        a.matchQuality - b.matchQuality ||
        a.level - b.level ||
        a.l.name.localeCompare(b.l.name),
    );

  const withDistrict = scored.map((s) => ({
    ...s.l,
    districtId: districtIdFromParents(s.l.parent),
  }));
  const unique = dedupePlaceRows(withDistrict).slice(0, 24);

  const items = unique.map((l) => mapItem(l));

  // Synthetic NATIONAL — Location DB has no NATIONAL row.
  const indiaQuery = /^(all\s*)?india|national|భారత|भारत/i.test(q);
  const allIndia = {
    id: "",
    name: "All India",
    nameTe: null as string | null,
    nameHi: null as string | null,
    level: "NATIONAL",
    parentId: null as string | null,
    postalCode: null as string | null,
    newsPlaceId: "",
    breadcrumb: [] as { id: string; name: string; nameTe: string | null; nameHi: string | null; level: string }[],
    path: "All India",
  };

  if (indiaQuery) {
    items.unshift(allIndia);
  } else if (q.length >= 2) {
    items.push(allIndia);
  }

  return json({
    items: items.slice(0, 25),
  });
});
