import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { readBody, wrap, type IdCtx } from "@/lib/http";
import { audit, requireStaff } from "@/lib/admin-guard";

export const PATCH = wrap<IdCtx>(async (req, { params }) => {
  const ctx = await requireStaff(req, "settings", "edit");
  const { id } = await params;
  const b = await readBody(req);
  await prisma.apiKey.update({ where: { id }, data: { active: !!b.active } });
  await audit(ctx, "apikey:toggle", "settings", id);
  return json({ ok: true });
});

export const DELETE = wrap<IdCtx>(async (req, { params }) => {
  const ctx = await requireStaff(req, "settings", "edit");
  const { id } = await params;
  await prisma.apiKey.delete({ where: { id } });
  await audit(ctx, "apikey:delete", "settings", id);
  return json({ ok: true });
});
