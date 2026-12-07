import type { UserGender } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { ApiError, readBody, str, wrap, type IdCtx } from "@/lib/http";
import { audit, requireStaff } from "@/lib/admin-guard";
import { isProductLang, normalizeProductLang } from "@/lib/langs";

const GENDERS = new Set<UserGender>(["MALE", "FEMALE", "OTHER", "PREFER_NOT_TO_SAY"]);

/** GET user + phone history for safety / verification. */
export const GET = wrap<IdCtx>(async (req, { params }) => {
  await requireStaff(req, "users", "view");
  const { id } = await params;
  const user = await prisma.user.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      gender: true,
      profileCompletedAt: true,
      phone: true,
      email: true,
      kind: true,
      guest: true,
      language: true,
      lastLoginAt: true,
      lastLoginPhone: true,
      lastSeenAt: true,
      createdAt: true,
      location: { select: { id: true, name: true } },
      fcmTokens: { select: { platform: true, activeOnFeedAt: true, createdAt: true } },
      phoneChangeLogs: {
        orderBy: { createdAt: "desc" },
        take: 50,
        select: { id: true, oldPhone: true, newPhone: true, reason: true, createdAt: true, ip: true },
      },
    },
  });
  if (!user) throw new ApiError("User not found", 404);
  const { fcmTokens, phoneChangeLogs, ...rest } = user;
  return json({
    item: {
      ...rest,
      appInstalled: fcmTokens.length > 0,
      platforms: [...new Set(fcmTokens.map((t) => t.platform).filter(Boolean))],
      phoneHistory: phoneChangeLogs,
    },
  });
});

/** PATCH {name?, gender?, language?, kind?: READER|CONTRIBUTOR}  (STAFF is managed in /desk/staff) */
export const PATCH = wrap<IdCtx>(async (req, { params }) => {
  const ctx = await requireStaff(req, "users", "edit");
  const { id } = await params;
  const b = await readBody(req);
  const u = await prisma.user.findUnique({ where: { id } });
  if (!u) throw new ApiError("User not found", 404);
  if (u.kind === "STAFF") throw new ApiError("Manage staff in the Staff area", 409);
  const data: Record<string, unknown> = {};
  if (b.name !== undefined) data.name = str(b.name, 80) ?? null;
  if (b.gender !== undefined) {
    if (b.gender === null || b.gender === "") data.gender = null;
    else {
      const raw = String(b.gender).toUpperCase();
      if (!GENDERS.has(raw as UserGender)) throw new ApiError("Invalid gender", 422);
      data.gender = raw as UserGender;
    }
  }
  if (b.language && isProductLang(String(b.language))) data.language = normalizeProductLang(String(b.language));
  if (b.kind && ["READER", "CONTRIBUTOR"].includes(b.kind)) data.kind = b.kind;
  const nextName = data.name !== undefined ? (data.name as string | null) : u.name;
  const nextGender = data.gender !== undefined ? (data.gender as UserGender | null) : u.gender;
  if (
    !u.profileCompletedAt &&
    typeof nextName === "string" &&
    nextName.trim().length >= 2 &&
    nextGender
  ) {
    data.profileCompletedAt = new Date();
  }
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
