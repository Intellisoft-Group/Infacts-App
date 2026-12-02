import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { requireUser, wrap } from "@/lib/http";

export const dynamic = "force-dynamic";

export const GET = wrap(async (req) => {
  const user = await requireUser(req);
  const application = await prisma.contributorApplication.findFirst({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
  });
  return json({ application, kind: user.kind, contributorId: user.contributorId });
});
