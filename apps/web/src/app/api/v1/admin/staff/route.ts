import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/auth";
import { json } from "@/lib/api";
import { ApiError, normalizePhone, readBody, str, wrap } from "@/lib/http";
import { audit, requireStaff } from "@/lib/admin-guard";
import { assertCanAssignRole } from "@/lib/staff-rbac";

export const dynamic = "force-dynamic";

export const GET = wrap(async (req) => {
  await requireStaff(req, "staff", "view");
  const rows = await prisma.staff.findMany({
    orderBy: { createdAt: "desc" },
    include: { user: true, role: { select: { id: true, name: true } } },
  });
  return json({
    items: rows.map((s) => ({
      id: s.id,
      userId: s.userId,
      name: s.user.name,
      email: s.user.email,
      phone: s.user.phone,
      role: s.role,
      active: s.active,
      districtScope: s.districtScope,
      createdAt: s.createdAt,
    })),
  });
});

export const POST = wrap(async (req) => {
  const ctx = await requireStaff(req, "staff", "edit");
  const b = await readBody(req);
  const name = str(b.name, 80);
  const email = str(b.email, 120)?.toLowerCase();
  const phone = str(b.phone, 20) ? normalizePhone(String(b.phone)) : undefined;
  const password = typeof b.password === "string" ? b.password : "";
  const roleId = str(b.roleId, 60);
  if (!name || !email || !roleId) throw new ApiError("name, email and roleId required", 422);
  if (password.length < 8) throw new ApiError("Password must be at least 8 characters", 422);
  const role = await prisma.role.findUnique({
    where: { id: roleId },
    include: { permissions: true },
  });
  if (!role) throw new ApiError("Role not found", 422);
  await assertCanAssignRole(ctx, role);

  const clash = await prisma.user.findFirst({
    where: { OR: [{ email }, ...(phone ? [{ phone }] : [])] },
    include: { staff: true },
  });
  if (clash?.staff) throw new ApiError("A staff account already exists for this email/phone", 409);

  const passwordHash = await hashPassword(password);
  const user = clash
    ? await prisma.user.update({
        where: { id: clash.id },
        data: { kind: "STAFF", verifiedStaff: true, name, guest: false },
      })
    : await prisma.user.create({ data: { name, email, phone, kind: "STAFF", verifiedStaff: true } });
  const staff = await prisma.staff.create({
    data: { userId: user.id, roleId, passwordHash, districtScope: str(b.districtScope, 80) ?? null },
  });
  await audit(ctx, "staff:create", "staff", staff.id);
  return json({ id: staff.id }, 201);
});
