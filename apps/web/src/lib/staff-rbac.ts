import type { AccessLevel } from "@prisma/client";
import { ApiError } from "./http";
import type { StaffContext } from "./admin-guard";
import { ADMIN_AREAS, type AdminArea } from "./tokens";

const RANK: Record<AccessLevel, number> = {
  NONE: 0,
  VIEW: 1,
  EDIT: 2,
  FULL: 3,
};

export function isSuperAdminRole(name: string) {
  return name === "Super Admin";
}

export function actorIsSuperAdmin(ctx: StaffContext) {
  return isSuperAdminRole(ctx.roleName);
}

function levelRank(level: AccessLevel | string | undefined) {
  return RANK[(level as AccessLevel) ?? "NONE"] ?? 0;
}

/** Actor may only grant levels they themselves hold (Super Admin: any). */
export function assertCanGrantPermissions(
  ctx: StaffContext,
  permissions: Record<string, string>
) {
  if (actorIsSuperAdmin(ctx)) return;
  for (const area of ADMIN_AREAS) {
    if (!(area in permissions)) continue;
    const want = permissions[area] as AccessLevel;
    if (!RANK[want] && want !== "NONE") throw new ApiError(`Invalid level for ${area}`, 422);
    const have = ctx.permissions.find((p) => p.area === area)?.level ?? "NONE";
    if (levelRank(want) > levelRank(have)) {
      throw new ApiError(`Cannot grant ${want} on ${area} (your level is ${have})`, 403);
    }
  }
}

/**
 * Who may assign a role to staff:
 * - Only Super Admin may assign Super Admin
 * - Others may only assign roles whose every area is ≤ their own level
 */
export async function assertCanAssignRole(
  ctx: StaffContext,
  role: { name: string; permissions?: { area: string; level: AccessLevel }[] }
) {
  if (isSuperAdminRole(role.name)) {
    if (!actorIsSuperAdmin(ctx)) {
      throw new ApiError("Only Super Admin can assign the Super Admin role", 403);
    }
    return;
  }
  if (actorIsSuperAdmin(ctx)) return;

  const perms = role.permissions;
  if (!perms) return;
  for (const area of ADMIN_AREAS as readonly AdminArea[]) {
    const target = perms.find((p) => p.area === area)?.level ?? "NONE";
    const have = ctx.permissions.find((p) => p.area === area)?.level ?? "NONE";
    if (levelRank(target) > levelRank(have)) {
      throw new ApiError(
        `Cannot assign role "${role.name}" — it exceeds your access on ${area}`,
        403
      );
    }
  }
}

/** Non–Super Admin cannot modify a Super Admin staff row. */
export function assertCanManageStaffTarget(ctx: StaffContext, targetRoleName: string) {
  if (isSuperAdminRole(targetRoleName) && !actorIsSuperAdmin(ctx)) {
    throw new ApiError("Only Super Admin can manage Super Admin accounts", 403);
  }
}
