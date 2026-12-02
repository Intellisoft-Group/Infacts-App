import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { str, wrap } from "@/lib/http";
import { requireStaff } from "@/lib/admin-guard";

export const dynamic = "force-dynamic";

export const GET = wrap(async (req) => {
  await requireStaff(req, "reporters", "view");
  const status = str(new URL(req.url).searchParams.get("status") ?? undefined, 20);
  const items = await prisma.contributorApplication.findMany({
    where: status ? { status: status as never } : {},
    orderBy: { updatedAt: "desc" },
    take: 200,
    include: { user: { select: { id: true, name: true, phone: true, email: true } } },
  });
  return json({ items });
});
