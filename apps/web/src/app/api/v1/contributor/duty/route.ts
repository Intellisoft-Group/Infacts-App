import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { readBody, wrap } from "@/lib/http";
import { requireContributor } from "@/lib/contributor";

export const POST = wrap(async (req) => {
  const user = await requireContributor(req);
  const b = await readBody(req);
  const onDuty = !!b.onDuty;
  await prisma.user.update({ where: { id: user.id }, data: { onDuty } });
  return json({ ok: true, onDuty });
});
