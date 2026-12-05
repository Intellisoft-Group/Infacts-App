import { prisma } from "./prisma";
import type { StaffContext } from "./admin-guard";

type Slim = { id: string; name: string; level: string; parentId: string | null };

/**
 * Reader counts rolled up so every location holds "itself + descendants".
 * Only locations that actually have readers (and their ancestors) are read — no full-tree load.
 */
async function rolledUpReaderCounts() {
  const groups = await prisma.user.groupBy({
    by: ["locationId"],
    where: { guest: false, kind: { in: ["READER", "CONTRIBUTOR"] }, locationId: { not: null } },
    _count: true,
  });
  const own: Record<string, number> = {};
  let total = 0;
  groups.forEach((g) => {
    if (g.locationId) {
      own[g.locationId] = g._count;
      total += g._count;
    }
  });

  const parentOf = new Map<string, string | null>();
  let frontier = Object.keys(own);
  for (let depth = 0; depth < 5 && frontier.length; depth++) {
    const rows = await prisma.location.findMany({ where: { id: { in: frontier } }, select: { id: true, parentId: true } });
    rows.forEach((r) => parentOf.set(r.id, r.parentId));
    frontier = Array.from(new Set(rows.map((r) => r.parentId).filter((p): p is string => !!p && !parentOf.has(p))));
  }

  const rolled: Record<string, number> = {};
  for (const [id, n] of Object.entries(own)) {
    let cur: string | null | undefined = id;
    const guard = new Set<string>();
    while (cur && !guard.has(cur)) {
      guard.add(cur);
      rolled[cur] = (rolled[cur] ?? 0) + n;
      cur = parentOf.get(cur);
    }
  }
  return { userCounts: rolled, totalReaders: total };
}

/** The selected location's ancestor chain (root first, selected last), walking up one level per query. */
async function ancestorChain(locationId: string): Promise<Slim[]> {
  const out: Slim[] = [];
  let id: string | null = locationId;
  for (let i = 0; i < 5 && id; i++) {
    const row: Slim | null = await prisma.location.findUnique({ where: { id }, select: { id: true, name: true, level: true, parentId: true } });
    if (!row) break;
    out.unshift(row);
    id = row.parentId;
  }
  return out;
}

/**
 * Everything the post editor needs besides the story itself.
 * `locations` = all STATE rows, plus (when `locationId` is given) the selected path and the
 * children of every node on it, so the cascade renders without a round trip. Other levels are
 * fetched lazily on the client via GET /api/v1/locations?parentId=.
 */
export async function loadEditorData(ctx: StaffContext, locationId?: string | null) {
  const path = locationId ? await ancestorChain(locationId) : [];
  const pathIds = path.map((p) => p.id);

  const [categories, locations, readers] = await Promise.all([
    prisma.category.findMany({ where: { active: true }, orderBy: { sortOrder: "asc" }, select: { id: true, nameEn: true } }),
    prisma.location.findMany({
      where: pathIds.length ? { OR: [{ level: "STATE" }, { parentId: { in: pathIds } }] } : { level: "STATE" },
      orderBy: [{ level: "asc" }, { name: "asc" }],
      select: { id: true, name: true, level: true, parentId: true },
    }),
    rolledUpReaderCounts(),
  ]);
  const n = (ctx.name ?? "").trim();
  const parts = n.split(/\s+/).filter(Boolean);
  return {
    categories,
    locations: locations.map((l) => ({ id: l.id, name: l.name, level: l.level, parentId: l.parentId, parentName: null as string | null })),
    /** readers per location id, rolled up (location + all descendants) */
    userCounts: readers.userCounts,
    totalReaders: readers.totalReaders,
    byline: parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.` : n || ctx.email?.split("@")[0] || "Infacts Desk",
    /** Staff role under byline — matches reader author.designation for desk editors */
    designation: ctx.roleName || "Infacts Desk",
    verified: true,
    scope: ctx.districtScope || "All locations",
  };
}
