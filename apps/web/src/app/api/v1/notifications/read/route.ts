import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { readBody, requireUser, wrap } from "@/lib/http";

/** POST {ids?: string[]} marks given (or all) notifications as read. */
export const POST = wrap(async (req) => {
  const user = await requireUser(req);
  const b = await readBody(req);
  const ids = Array.isArray(b.ids) ? (b.ids as string[]) : undefined;
  const r = await prisma.notification.updateMany({
    where: { userId: user.id, read: false, ...(ids ? { id: { in: ids } } : {}) },
    data: { read: true },
  });
  return json({ ok: true, updated: r.count });
});
