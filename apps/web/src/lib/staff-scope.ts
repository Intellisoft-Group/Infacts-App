import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { ApiError } from "./http";
import { descendantIds } from "./locations";

/** Resolve staff.districtScope (location id or name) → root location id. */
export async function resolveScopeRootId(districtScope: string | null | undefined): Promise<string | null> {
  const raw = districtScope?.trim();
  if (!raw) return null;
  const byId = await prisma.location.findUnique({ where: { id: raw }, select: { id: true } });
  if (byId) return byId.id;
  const byName = await prisma.location.findFirst({
    where: { name: { equals: raw, mode: "insensitive" } },
    select: { id: true },
  });
  return byName?.id ?? null;
}

/** Allowed location ids for a scoped staff member (scope root + descendants). */
export async function scopeLocationIds(districtScope: string | null | undefined): Promise<string[] | null> {
  const root = await resolveScopeRootId(districtScope);
  if (!root) return null;
  const kids = await descendantIds(root);
  return [root, ...kids];
}

export async function storyWhereForScope(districtScope: string | null | undefined): Promise<Prisma.StoryWhereInput | null> {
  const ids = await scopeLocationIds(districtScope);
  if (!ids) return null;
  return { OR: [{ locationId: { in: ids } }, { locationId: null }] };
}

/** Throw if locationId is outside staff districtScope. Blank scope = all. */
export async function assertLocationInScope(districtScope: string | null | undefined, locationId: string | null | undefined) {
  const ids = await scopeLocationIds(districtScope);
  if (!ids) return;
  if (!locationId) throw new ApiError("Pick a place inside your assigned area", 422);
  if (!ids.includes(locationId)) throw new ApiError("That place is outside your assigned area", 403);
}
