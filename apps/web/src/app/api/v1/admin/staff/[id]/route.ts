import { prisma } from "@/lib/prisma";
import { hashPassword, revokeRefreshTokensForUser } from "@/lib/auth";
import { json } from "@/lib/api";
import { ApiError, readBody, str, wrap, type IdCtx } from "@/lib/http";
import { audit, requireStaff } from "@/lib/admin-guard";
import { revokeAllAdminSessions } from "@/lib/admin-sessions";
import { assertCanAssignRole, assertCanManageStaffTarget } from "@/lib/staff-rbac";

/** PATCH {name?, roleId?, active?, districtScope?, password?} */
export const PATCH = wrap<IdCtx>(async (req, { params }) => {
  const ctx = await requireStaff(req, "staff", "edit");
  const { id } = await params;
  const b = await readBody(req);
  const staff = await prisma.staff.findUnique({
    where: { id },
    include: { role: { include: { permissions: true } } },
  });
  if (!staff) throw new ApiError("Staff not found", 404);
  assertCanManageStaffTarget(ctx, staff.role.name);
  if (staff.userId === ctx.userId && b.active === false) throw new ApiError("You cannot deactivate yourself", 409);

  const sData: Record<string, unknown> = {};
  if (b.roleId) {
    const role = await prisma.role.findUnique({
      where: { id: String(b.roleId) },
      include: { permissions: true },
    });
    if (!role) throw new ApiError("Role not found", 422);
    await assertCanAssignRole(ctx, role);
    sData.roleId = role.id;
  }
  if (typeof b.active === "boolean") sData.active = b.active;
  if (b.districtScope !== undefined) sData.districtScope = str(b.districtScope, 80) ?? null;
  let passwordChanged = false;
  if (typeof b.password === "string" && b.password) {
    if (b.password.length < 8) throw new ApiError("Password must be at least 8 characters", 422);
    sData.passwordHash = await hashPassword(b.password);
    passwordChanged = true;
  }
  if (Object.keys(sData).length) await prisma.staff.update({ where: { id }, data: sData });
  if (b.name !== undefined) await prisma.user.update({ where: { id: staff.userId }, data: { name: str(b.name, 80) ?? null } });
  if (passwordChanged || b.active === false || b.roleId) {
    await revokeAllAdminSessions(staff.userId);
    await revokeRefreshTokensForUser(staff.userId);
  }
  await audit(ctx, "staff:update", "staff", id, { fields: Object.keys(sData) });
  return json({ ok: true });
});

export const DELETE = wrap<IdCtx>(async (req, { params }) => {
  const ctx = await requireStaff(req, "staff", "edit");
  const { id } = await params;
  const staff = await prisma.staff.findUnique({
    where: { id },
    include: { role: true },
  });
  if (!staff) throw new ApiError("Staff not found", 404);
  assertCanManageStaffTarget(ctx, staff.role.name);
  if (staff.userId === ctx.userId) throw new ApiError("You cannot remove yourself", 409);
  await prisma.staff.update({ where: { id }, data: { active: false } });
  await revokeAllAdminSessions(staff.userId);
  await revokeRefreshTokensForUser(staff.userId);
  await audit(ctx, "staff:deactivate", "staff", id);
  return json({ ok: true });
});
