import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { ApiError, wrap } from "@/lib/http";
import { audit, requireAnyStaff } from "@/lib/admin-guard";
import { putObject } from "@/lib/media-storage";
import { bunnyAssetKey } from "@/lib/ingest/asset-key";
import { mediaGeoFromLocation } from "@/lib/media-geo";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const ALLOWED: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/gif": ".gif",
  "video/mp4": ".mp4",
  "audio/mpeg": ".mp3",
  "audio/mp4": ".m4a",
};
const MAX_BYTES = 100 * 1024 * 1024;

/** multipart/form-data: file (+ optional alt, storyId) */
export const POST = wrap(async (req) => {
  const ctx = await requireAnyStaff(req, ["media", "editor"], "edit");
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) throw new ApiError("file required", 422);
  const ext = ALLOWED[file.type];
  if (!ext) throw new ApiError(`Unsupported type ${file.type || "unknown"}`, 415);
  if (file.size > MAX_BYTES) throw new ApiError("File too large (100MB max)", 413);

  const storyIdRaw = form.get("storyId");
  const storyId = typeof storyIdRaw === "string" && storyIdRaw ? storyIdRaw : null;

  let geo = await mediaGeoFromLocation(null, null);
  geo = { ...geo, bucket: "unassigned" };
  if (storyId) {
    const story = await prisma.story.findUnique({
      where: { id: storyId },
      select: { locationId: true, reach: true },
    });
    if (story) geo = await mediaGeoFromLocation(story.locationId, story.reach);
  }

  const buf = Buffer.from(await file.arrayBuffer());
  const name = bunnyAssetKey(new Date(), ext.replace(/^\./, ""), geo);

  let stored;
  try {
    stored = await putObject(name, buf, file.type);
  } catch (e) {
    throw new ApiError((e as Error).message || "Upload failed", 502);
  }

  let width: number | undefined;
  let height: number | undefined;
  if (file.type.startsWith("image/") && file.type !== "image/gif") {
    try {
      const sharp = (await import("sharp")).default;
      const meta = await sharp(buf).metadata();
      width = meta.width;
      height = meta.height;
    } catch {
      /* dimensions are optional */
    }
  }
  const alt = form.get("alt");
  const asset = await prisma.mediaAsset.create({
    data: {
      url: stored.url,
      objectKey: stored.name,
      mimeType: file.type,
      sizeBytes: file.size,
      width,
      height,
      alt: typeof alt === "string" && alt ? alt.slice(0, 200) : null,
      storyId,
      uploadedBy: ctx.userId,
    },
  });
  await audit(ctx, "media:upload", "media", asset.id, { backend: stored.backend, objectKey: stored.name });
  return json({ item: asset }, 201);
});
