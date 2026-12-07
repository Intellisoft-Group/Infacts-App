import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { ApiError, requireUser, wrap } from "@/lib/http";
import { putObject } from "@/lib/media-storage";
import { bunnyKycAssetKey } from "@/lib/ingest/asset-key";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const ALLOWED: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};
const MAX_BYTES = 8 * 1024 * 1024; // 8MB — KYC photos

/**
 * Authenticated reader/contributor image upload (KYC docs, etc.).
 * multipart/form-data: file (+ optional purpose=kyc-front|kyc-back|kyc-selfie)
 */
export const POST = wrap(async (req) => {
  const user = await requireUser(req);
  if (user.guest) throw new ApiError("Sign in to upload", 403);

  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) throw new ApiError("file required", 422);
  const nameHint = (file.name || "").toLowerCase();
  const mimeFromName = nameHint.endsWith(".png")
    ? "image/png"
    : nameHint.endsWith(".webp")
      ? "image/webp"
      : nameHint.endsWith(".jpg") || nameHint.endsWith(".jpeg")
        ? "image/jpeg"
        : null;
  const mime = (file.type && ALLOWED[file.type] ? file.type : null) || mimeFromName || "image/jpeg";
  const ext = ALLOWED[mime];
  if (!ext) throw new ApiError(`Unsupported type ${mime}`, 415);
  if (file.size > MAX_BYTES) throw new ApiError("File too large (8MB max)", 413);

  const purposeRaw = form.get("purpose");
  const purpose =
    typeof purposeRaw === "string" && purposeRaw.trim()
      ? purposeRaw.trim().slice(0, 40)
      : "kyc";

  const buf = Buffer.from(await file.arrayBuffer());
  // One Bunny folder per user: kyc/{userId}/… (never mixed with other applicants)
  const name = bunnyKycAssetKey({
    userId: user.id,
    purpose,
    ext: ext.replace(/^\./, ""),
  });

  let stored;
  try {
    stored = await putObject(name, buf, mime);
  } catch (e) {
    throw new ApiError((e as Error).message || "Upload failed", 502);
  }

  let width: number | undefined;
  let height: number | undefined;
  try {
    const sharp = (await import("sharp")).default;
    const meta = await sharp(buf).metadata();
    width = meta.width;
    height = meta.height;
  } catch {
    /* optional */
  }

  const asset = await prisma.mediaAsset.create({
    data: {
      url: stored.url,
      objectKey: stored.name,
      mimeType: mime,
      sizeBytes: file.size,
      width,
      height,
      alt: purpose,
      uploadedBy: user.id,
    },
  });

  return json(
    {
      item: {
        id: asset.id,
        url: asset.url,
        purpose,
      },
    },
    201,
  );
});
