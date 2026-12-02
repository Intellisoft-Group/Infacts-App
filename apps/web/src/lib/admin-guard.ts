import { redirect } from "next/navigation";
import type { AccessLevel, Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import {
  accessFor,
  canEdit,
  canView,
  getAdminSessionUser,
  getBearerPayload,
  getBearerUser,
} from "./auth";
import { assertCsrfForCookieAuth } from "./csrf";
import { ApiError } from "./http";
import { loadUserWithStaff } from "./session";
import { staffLoginHref } from "./staff-paths";
import type { AdminArea } from "./tokens";

export type StaffContext = {
  userId: string;
  staffId: string;
  name: string | null;
  email: string | null;
  roleName: string;
  permissions: { area: string; level: AccessLevel }[];
  districtScope: string | null;
};

type LoadedUser = NonNullable<Awaited<ReturnType<typeof loadUserWithStaff>>>;

function toContext(user: LoadedUser | null): StaffContext | null {
  if (!user || !user.staff || !user.staff.active) return null;
  return {
    userId: user.id,
    staffId: user.staff.id,
    name: user.name,
    email: user.email,
    roleName: user.staff.role.name,
    permissions: user.staff.role.permissions.map((p) => ({ area: p.area, level: p.level })),
    districtScope: user.staff.districtScope,
  };
}

/** Staff context from cookie session (server components / route handlers). */
export async function getStaffFromCookie(): Promise<StaffContext | null> {
  const u = await getAdminSessionUser();
  if (!u) return null;
  return toContext(await loadUserWithStaff(u.id));
}

export async function getStaffFromRequest(req: Request): Promise<StaffContext | null> {
  assertCsrfForCookieAuth(req);
  const authz = req.headers.get("authorization");
  if (authz?.startsWith("Bearer ")) {
    // Admin APIs require a desk-bound token (sid + live AdminSession), not app JWTs.
    const payload = await getBearerPayload(authz);
    if (!payload?.desk || !payload.sid) return null;
    const bearer = await getBearerUser(authz);
    if (!bearer) return null;
    return toContext(await loadUserWithStaff(bearer.id));
  }
  return getStaffFromCookie();
}

export function levelOf(ctx: StaffContext, area: AdminArea): AccessLevel {
  return accessFor(ctx.permissions, area);
}

/** Route-handler guard. */
export async function requireStaff(
  req: Request,
  area: AdminArea,
  need: "view" | "edit" = "view"
): Promise<StaffContext> {
  assertCsrfForCookieAuth(req);
  const ctx = await getStaffFromRequest(req);
  if (!ctx) throw new ApiError("Unauthorized", 401);
  const level = levelOf(ctx, area);
  if (need === "view" ? !canView(level) : !canEdit(level)) {
    throw new ApiError("Forbidden", 403);
  }
  return ctx;
}

/** Passes when the staff member has the needed level on at least one of the areas. */
export async function requireAnyStaff(
  req: Request,
  areas: AdminArea[],
  need: "view" | "edit" = "view"
): Promise<StaffContext> {
  assertCsrfForCookieAuth(req);
  const ctx = await getStaffFromRequest(req);
  if (!ctx) throw new ApiError("Unauthorized", 401);
  const ok = areas.some((a) => {
    const l = levelOf(ctx, a);
    return need === "view" ? canView(l) : canEdit(l);
  });
  if (!ok) throw new ApiError("Forbidden", 403);
  return ctx;
}

/** Server-component guard — redirects instead of throwing. */
export async function requirePage(area: AdminArea) {
  const ctx = await getStaffFromCookie();
  if (!ctx) redirect(staffLoginHref());
  const level = levelOf(ctx, area);
  // "Hidden from the menu. Direct links land here." — AccessStates · No access
  if (!canView(level)) redirect("/admin/access?area=" + area);
  return { ctx, level, canEdit: canEdit(level) };
}

export async function audit(
  ctx: StaffContext | null,
  action: string,
  area?: string,
  entityId?: string,
  meta?: Prisma.InputJsonValue
) {
  try {
    await prisma.auditLog.create({
      data: { staffId: ctx?.staffId, action, area, entityId, meta },
    });
  } catch {
    /* audit must never break a request */
  }
}
