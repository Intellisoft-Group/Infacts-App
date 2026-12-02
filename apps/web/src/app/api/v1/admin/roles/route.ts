import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { ApiError, readBody, str, wrap } from "@/lib/http";
import { audit, requireStaff } from "@/lib/admin-guard";
import { ADMIN_AREAS } from "@/lib/tokens";

export const dynamic = "force-dynamic";

export const GET = wrap(async (req) => {
  await requireStaff(req, "roles", "view");
  const roles = await prisma.role.findMany({
    orderBy: { createdAt: "asc" },
    include: { permissions: true, _count: { select: { staff: true } } },
  });
  return json({
    areas: ADMIN_AREAS,
    items: roles.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      staffCount: r._count.staff,
      permissions: Object.fromEntries(r.permissions.map((p) => [p.area, p.level])),
    })),
  });
});

export const POST = wrap(async (req) => {
  const ctx = await requireStaff(req, "roles", "edit");
  const b = await readBody(req);
  const name = str(b.name, 60);
  if (!name) throw new ApiError("name required", 422);
  if (await prisma.role.findUnique({ where: { name } })) throw new ApiError("Role name exists", 409);
  const role = await prisma.role.create({
    data: {
      name,
      description: str(b.description, 200),
      permissions: { create: ADMIN_AREAS.map((area) => ({ area, level: "NONE" as const })) },
    },
  });
  await audit(ctx, "role:create", "roles", role.id);
  return json({ id: role.id }, 201);
});
