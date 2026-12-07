import type { Prisma, User } from "@prisma/client";
import { ApiError, requireUser } from "./http";
import { ancestorsOf, descendantIds, resolveNewsPlaceId } from "./locations";

export async function requireContributor(req: Request): Promise<User> {
  const u = await requireUser(req);
  if (u.kind !== "CONTRIBUTOR" && u.kind !== "STAFF") {
    throw new ApiError("Contributor access required. Apply via /contributor/apply.", 403);
  }
  return u;
}

export function newContributorId() {
  return "INF-" + Math.random().toString(36).slice(2, 8).toUpperCase();
}

/**
 * Place ids a contributor may cover: their news place + ancestors + descendants.
 * Empty when they have no home location (national-only tasks).
 */
export async function contributorCoverageIds(
  contributorLocationId: string | null | undefined
): Promise<string[]> {
  const placeId = await resolveNewsPlaceId(contributorLocationId);
  if (!placeId) return [];
  const [ancestors, descendants] = await Promise.all([
    ancestorsOf(placeId),
    descendantIds(placeId),
  ]);
  const ids = new Set<string>([placeId]);
  for (const a of ancestors) {
    if (a.level !== "PINCODE") ids.add(a.id);
  }
  for (const d of descendants) ids.add(d);
  return [...ids];
}

/** National (no place) or same place tree as the contributor. */
export async function contributorCanAccessTask(
  contributorLocationId: string | null | undefined,
  taskLocationId: string | null | undefined
): Promise<boolean> {
  if (!taskLocationId) return true;
  const placeId = await resolveNewsPlaceId(taskLocationId);
  // Misconfigured / unresolvable place — do not treat as national.
  if (!placeId) return false;
  const coverage = await contributorCoverageIds(contributorLocationId);
  if (!coverage.length) return false;
  return coverage.includes(placeId);
}

/** Prisma filter for OPEN tasks visible on the reporter board. */
export async function openTaskWhereForContributor(
  contributorLocationId: string | null | undefined
): Promise<Prisma.TaskWhereInput> {
  const coverage = await contributorCoverageIds(contributorLocationId);
  if (!coverage.length) {
    return { status: "OPEN", locationId: null };
  }
  return {
    status: "OPEN",
    OR: [{ locationId: null }, { locationId: { in: coverage } }],
  };
}
