import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { ApiError, wrap, type IdCtx } from "@/lib/http";
import { contributorCanAccessTask, requireContributor } from "@/lib/contributor";

export const POST = wrap<IdCtx>(async (req, { params }) => {
  const user = await requireContributor(req);
  const { id } = await params;
  const existing = await prisma.task.findUnique({
    where: { id },
    select: { id: true, status: true, locationId: true },
  });
  if (!existing) throw new ApiError("Task not found", 404);
  if (existing.status !== "OPEN") throw new ApiError("Task already claimed", 409);

  const allowed = await contributorCanAccessTask(user.locationId, existing.locationId);
  if (!allowed) {
    if (existing.locationId && !user.locationId) {
      throw new ApiError("Set your reporting place before claiming local tasks", 422);
    }
    throw new ApiError("Outside your reporting area", 403);
  }

  const r = await prisma.task.updateMany({
    where: { id, status: "OPEN" },
    data: { status: "CLAIMED", claimedById: user.id },
  });
  if (r.count === 0) throw new ApiError("Task already claimed", 409);

  const task = await prisma.task.findUnique({ where: { id } });
  return json({ task });
});
