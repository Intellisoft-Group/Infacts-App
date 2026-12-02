import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { ApiError, wrap } from "@/lib/http";
import { audit, getStaffFromRequest } from "@/lib/admin-guard";
import { putObject } from "@/lib/media-storage";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const ALLOWED: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};
const MAX_BYTES = 5 * 1024 * 1024;

/** multipart/form-data: file — any signed-in staff can update their own avatar. */
export const POST = wrap(async (req) => {
  const ctx = await getStaffFromRequest(req);
  if (!ctx) throw new ApiError("Unauthorized", 401);

  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) throw new ApiError("file required", 422);
  const ext = ALLOWED[file.type];
  if (!ext) throw new ApiError("Use a JPG, PNG or WebP image", 415);
  if (file.size > MAX_BYTES) throw new ApiError("Image too large (5MB max)", 413);

  const buf = Buffer.from(await file.arrayBuffer());
  const name = `avatars/avatar-${ctx.userId.slice(0, 8)}-${Date.now()}${ext}`;

  let stored;
  try {
    stored = await putObject(name, buf, file.type);
  } catch (e) {
    throw new ApiError((e as Error).message || "Upload failed", 502);
  }

  await prisma.user.update({ where: { id: ctx.userId }, data: { avatarUrl: stored.url } });
  await audit(ctx, "account:avatar", "account", undefined, { backend: stored.backend });
  return json({ ok: true, avatarUrl: stored.url });
});

/** Remove profile photo. */
export const DELETE = wrap(async (req) => {
  const ctx = await getStaffFromRequest(req);
  if (!ctx) throw new ApiError("Unauthorized", 401);
  await prisma.user.update({ where: { id: ctx.userId }, data: { avatarUrl: null } });
  await audit(ctx, "account:avatar-clear", "account");
  return json({ ok: true });
});
