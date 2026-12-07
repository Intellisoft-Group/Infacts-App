import { json } from "@/lib/api";
import { ApiError, readBody, wrap } from "@/lib/http";
import { audit, requireStaff } from "@/lib/admin-guard";
import { RESOURCES, assertLocationHierarchy, buildData, delegate } from "@/lib/admin-resources";
import { deleteObject } from "@/lib/media-storage";
import { prisma } from "@/lib/prisma";

type Ctx = { params: Promise<{ resource: string; id: string }> };

function getRes(name: string) {
  const res = RESOURCES[name];
  if (!res) throw new ApiError("Unknown resource", 404);
  return res;
}

export const dynamic = "force-dynamic";

export const GET = wrap<Ctx>(async (req, { params }) => {
  const { resource, id } = await params;
  const res = getRes(resource);
  await requireStaff(req, res.area, "view");
  const item = await delegate(res).findUnique({ where: { id }, include: res.include });
  if (!item) throw new ApiError("Not found", 404);
  return json({ item });
});

export const PATCH = wrap<Ctx>(async (req, { params }) => {
  const { resource, id } = await params;
  const res = getRes(resource);
  const ctx = await requireStaff(req, res.area, "edit");
  const d = delegate(res);
  const row = await d.findUnique({ where: { id } });
  if (!row) throw new ApiError("Not found", 404);
  const body = await readBody(req);

  if (typeof body.action === "string") {
    if (!res.onAction) throw new ApiError("Unknown action", 422);
    await res.onAction(body.action, row, body, ctx);
  } else {
    const data = buildData(res, body, "update");
    if (res.model === "factCheckClaim" && "verdict" in data) data.reviewedBy = ctx.userId;
    if (res.model === "invoice" && data.status === "paid" && !data.paidAt) data.paidAt = new Date();
    if (res.model === "campaign") {
      const { foldCreativeFromBody } = await import("@/lib/ad-events");
      const { feedLiveBlockReason } = await import("@/lib/campaigns");
      const c = row as {
        format?: string;
        creative?: unknown;
        headline?: string | null;
        imageUrl?: string | null;
        ctaUrl?: string | null;
      };
      const format = String(data.format ?? c.format ?? "SPONSORED_CARD");
      const creative = foldCreativeFromBody(format, body as Record<string, unknown>, c.creative);
      if (creative !== undefined) data.creative = creative;
      const block = feedLiveBlockReason(data, {
        format: c.format,
        creative: c.creative,
        headline: c.headline,
        imageUrl: c.imageUrl,
        ctaUrl: c.ctaUrl,
      });
      if (block) throw new ApiError(block, 422);
    }
    if (res.model === "location" && ("level" in data || "parentId" in data)) {
      await assertLocationHierarchy(data, { level: row.level, parentId: row.parentId });
    }
    if (res.model === "task" && "locationId" in data) {
      const { resolveNewsPlaceId } = await import("@/lib/locations");
      data.locationId = data.locationId
        ? await resolveNewsPlaceId(String(data.locationId))
        : null;
    }
    if (Object.keys(data).length) await d.update({ where: { id }, data });
  }
  await audit(ctx, `update:${resource}`, res.area, id, typeof body.action === "string" ? { action: body.action } : undefined);
  const item = await d.findUnique({ where: { id }, include: res.include });
  return json({ item });
});

export const DELETE = wrap<Ctx>(async (req, { params }) => {
  const { resource, id } = await params;
  const res = getRes(resource);
  if (!res.remove) throw new ApiError("Not allowed", 405);
  const ctx = await requireStaff(req, res.area, "edit");

  // Media library: remove Bunny/local object, then the DB row
  if (resource === "media") {
    const asset = await prisma.mediaAsset.findUnique({ where: { id } });
    if (!asset) throw new ApiError("Not found", 404);
    await deleteObject(asset.objectKey);
    await prisma.mediaAsset.delete({ where: { id } });
    await audit(ctx, "delete:media", res.area, id, { objectKey: asset.objectKey });
    return json({ ok: true });
  }

  try {
    await delegate(res).delete({ where: { id } });
  } catch (e) {
    const code = (e as { code?: string }).code;
    if (code === "P2025") throw new ApiError("Not found", 404);
    if (code === "P2003") throw new ApiError("In use by other records — remove or archive them first", 409);
    throw e;
  }
  await audit(ctx, `delete:${resource}`, res.area, id);
  return json({ ok: true });
});
