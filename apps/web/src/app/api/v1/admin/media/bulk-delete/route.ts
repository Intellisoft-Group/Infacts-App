import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { ApiError, readBody, wrap } from "@/lib/http";
import { audit, requireStaff } from "@/lib/admin-guard";
import { deleteObject } from "@/lib/media-storage";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_IDS = 100;

/** POST { ids: string[] } — delete MediaAsset rows and Bunny/local objects. */
export const POST = wrap(async (req) => {
  const ctx = await requireStaff(req, "media", "edit");
  const body = await readBody(req);
  const raw = body.ids;
  if (!Array.isArray(raw) || raw.length === 0) throw new ApiError("ids required", 422);
  const ids = [...new Set(raw.map((x) => String(x).trim()).filter(Boolean))].slice(0, MAX_IDS);
  if (!ids.length) throw new ApiError("ids required", 422);

  const assets = await prisma.mediaAsset.findMany({
    where: { id: { in: ids } },
    select: { id: true, objectKey: true },
  });
  const found = new Map(assets.map((a) => [a.id, a]));

  let deleted = 0;
  const failed: { id: string; error: string }[] = [];

  for (const id of ids) {
    const asset = found.get(id);
    if (!asset) {
      failed.push({ id, error: "Not found" });
      continue;
    }
    try {
      await deleteObject(asset.objectKey);
      await prisma.mediaAsset.delete({ where: { id } });
      deleted += 1;
    } catch (e) {
      failed.push({ id, error: (e as Error).message || "Delete failed" });
    }
  }

  if (deleted) {
    await audit(ctx, "delete:media:bulk", "media", undefined, { deleted, failed: failed.length, ids: ids.slice(0, 20) });
  }

  return json({ deleted, failed });
});
