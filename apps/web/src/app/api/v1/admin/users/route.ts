import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { int, str, wrap } from "@/lib/http";
import { requireStaff } from "@/lib/admin-guard";

export const dynamic = "force-dynamic";

export const GET = wrap(async (req) => {
  await requireStaff(req, "users", "view");
  const sp = new URL(req.url).searchParams;
  const page = int(sp.get("page"), 1, 1, 100000);
  const limit = int(sp.get("limit"), 30, 1, 200);
  const where: Prisma.UserWhereInput = {};
  const kind = str(sp.get("kind") ?? undefined, 20);
  if (kind) where.kind = kind as never;
  if (sp.get("guest") === "1") where.guest = true;
  if (sp.get("guest") === "0") where.guest = false;
  const q = str(sp.get("q") ?? undefined, 80);
  if (q) {
    where.OR = [
      { name: { contains: q, mode: "insensitive" } },
      { phone: { contains: q } },
      { email: { contains: q, mode: "insensitive" } },
    ];
  }
  const [items, total] = await Promise.all([
    prisma.user.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
      select: {
        id: true,
        name: true,
        gender: true,
        profileCompletedAt: true,
        phone: true,
        email: true,
        kind: true,
        language: true,
        guest: true,
        lastLoginAt: true,
        lastLoginPhone: true,
        createdAt: true,
        location: { select: { name: true } },
        _count: { select: { likes: true, saves: true, history: true } },
      },
    }),
    prisma.user.count({ where }),
  ]);
  return json({ items, total, page, limit });
});
