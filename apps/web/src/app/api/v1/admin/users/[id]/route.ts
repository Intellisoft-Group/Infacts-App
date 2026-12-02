import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { ApiError, readBody, str, wrap, type IdCtx } from "@/lib/http";
import { audit, requireStaff } from "@/lib/admin-guard";
import { isProductLang, normalizeProductLang } from "@/lib/langs";

/** GET user + phone history for safety / verification. */
export const GET = wrap<IdCtx>(async (req, { params }) => {
  await requireStaff(req, "users", "view");
  const { id } = await params;
  const user = await prisma.user.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      phone: true,
      email: true,
      kind: true,
      guest: true,
      language: true,
      lastLoginAt: true,
      lastLoginPhone: true,
      createdAt: true,
      location: { select: { id: true, name: true } },
      phoneChangeLogs: {
        orderBy: { createdAt: "desc" },
        take: 50,
        select: { id: true, oldPhone: true, newPhone: true, reason: true, createdAt: true, ip: true },
      },
    },
  });
  if (!user) throw new ApiError("User not found", 404);
  return json({
    item: {
      ...user,
      phoneHistory: user.phoneChangeLogs,
    },
  });
});

/** PATCH {name?, language?, kind?: READER|CONTRIBUTOR}  (STAFF is managed in /admin/staff) */
export const PATCH = wrap<IdCtx>(async (req, { params }) => {
  const ctx = await requireStaff(req, "users", "edit");
  const { id } = await params;
  const b = await readBody(req);
  const u = await prisma.user.findUnique({ where: { id } });
  if (!u) throw new ApiError("User not found", 404);
  if (u.kind === "STAFF") throw new ApiError("Manage staff in the Staff area", 409);
  const data: Record<string, unknown> = {};
  if (b.name !== undefined) data.name = str(b.name, 80) ?? null;
  if (b.language && isProductLang(String(b.language))) data.language = normalizeProductLang(String(b.language));
  if (b.kind && ["READER", "CONTRIBUTOR"].includes(b.kind)) data.kind = b.kind;
  await prisma.user.update({ where: { id }, data });
  await audit(ctx, "user:update", "users", id, data as never);
  return json({ ok: true });
});

export const DELETE = wrap<IdCtx>(async (req, { params }) => {
  const ctx = await requireStaff(req, "users", "edit");
  const { id } = await params;
  const u = await prisma.user.findUnique({ where: { id } });
  if (!u) throw new ApiError("User not found", 404);
  if (u.kind === "STAFF") throw new ApiError("Cannot delete staff users here", 409);
  try {
    await prisma.user.delete({ where: { id } });
  } catch (e) {
    const code = (e as { code?: string })?.code;
    if (code === "P2003" || code === "P2014") {
      throw new ApiError("User has authored content and cannot be deleted", 409);
    }
    throw e;
  }
  await audit(ctx, "user:delete", "users", id);
  return json({ ok: true });
});
