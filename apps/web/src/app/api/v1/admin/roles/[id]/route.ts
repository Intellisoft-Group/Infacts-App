import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { ApiError, readBody, str, wrap, type IdCtx } from "@/lib/http";
import { audit, requireStaff } from "@/lib/admin-guard";
import { assertCanGrantPermissions } from "@/lib/staff-rbac";
import { ADMIN_AREAS } from "@/lib/tokens";

const LEVELS = ["NONE", "VIEW", "EDIT", "FULL"];

/** PUT {name?, description?, permissions: {area: level}} */
export const PUT = wrap<IdCtx>(async (req, { params }) => {
  const ctx = await requireStaff(req, "roles", "edit");
  const { id } = await params;
  const b = await readBody(req);
  const role = await prisma.role.findUnique({ where: { id } });
  if (!role) throw new ApiError("Role not found", 404);
  if (role.name === "Super Admin") throw new ApiError("Super Admin is locked", 409);

  const data: Record<string, unknown> = {};
  if (b.name) data.name = str(b.name, 60);
  if (b.description !== undefined) data.description = str(b.description, 200) ?? null;
  if (Object.keys(data).length) await prisma.role.update({ where: { id }, data });

  const perms = (b.permissions ?? {}) as Record<string, string>;
  assertCanGrantPermissions(ctx, perms);
  for (const area of ADMIN_AREAS) {
    if (!(area in perms)) continue;
    const level = perms[area];
    if (!LEVELS.includes(level)) throw new ApiError(`Invalid level for ${area}`, 422);
    await prisma.rolePermission.upsert({
      where: { roleId_area: { roleId: id, area } },
      update: { level: level as never },
      create: { roleId: id, area, level: level as never },
    });
  }
  await audit(ctx, "role:update", "roles", id);
  return json({ ok: true });
});

export const DELETE = wrap<IdCtx>(async (req, { params }) => {
  const ctx = await requireStaff(req, "roles", "edit");
  const { id } = await params;
  const role = await prisma.role.findUnique({ where: { id }, include: { _count: { select: { staff: true } } } });
  if (!role) throw new ApiError("Role not found", 404);
  if (role.name === "Super Admin") throw new ApiError("Super Admin is locked", 409);
  if (role._count.staff > 0) throw new ApiError("Role is assigned to staff; reassign them first", 409);
  await prisma.role.delete({ where: { id } });
  await audit(ctx, "role:delete", "roles", id);
  return json({ ok: true });
});
