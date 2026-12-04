import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { int, wrap } from "@/lib/http";
import { requireStaff } from "@/lib/admin-guard";

export const dynamic = "force-dynamic";

/** GET — recent lead-form submissions for desk. */
export const GET = wrap(async (req) => {
  await requireStaff(req, "ads", "view");
  const sp = new URL(req.url).searchParams;
  const page = int(sp.get("page"), 1, 1, 100000);
  const limit = int(sp.get("limit"), 50, 1, 200);
  const campaignId = sp.get("campaignId")?.trim();

  const where = campaignId ? { campaignId } : {};
  const [items, total] = await Promise.all([
    prisma.adLead.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
      include: {
        campaign: { select: { id: true, name: true, format: true, status: true } },
      },
    }),
    prisma.adLead.count({ where }),
  ]);

  return json({ items, total, page, limit });
});
