import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { wrap } from "@/lib/http";
import { openTaskWhereForContributor, requireContributor } from "@/lib/contributor";

export const dynamic = "force-dynamic";

export const GET = wrap(async (req) => {
  const user = await requireContributor(req);
  const mine = ["1", "true"].includes(new URL(req.url).searchParams.get("mine") ?? "");
  const where = mine
    ? { claimedById: user.id }
    : await openTaskWhereForContributor(user.locationId);
  const rows = await prisma.task.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 100,
    include: { location: { select: { id: true, name: true, level: true } } },
  });
  return json({
    items: rows.map((t) => ({
      id: t.id,
      title: t.title,
      description: t.description,
      payHintInr: t.payHintInr,
      status: t.status,
      dueAt: t.dueAt,
      storyId: t.storyId,
      location: t.location,
      createdAt: t.createdAt,
    })),
  });
});
