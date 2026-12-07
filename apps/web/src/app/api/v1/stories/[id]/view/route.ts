import { json } from "@/lib/api";
import { ApiError, currentUser, readBody, wrap, type IdCtx } from "@/lib/http";
import { recordView } from "@/lib/pay";

/** Count a view when seconds >= 3, once per user within 30 days of publish. */
export const POST = wrap<IdCtx>(async (req, { params }) => {
  const { assertPublicRateLimit } = await import("@/lib/public-rate-limit");
  await assertPublicRateLimit(req, "story-view", 120, 60_000);
  const { id } = await params;
  const user = await currentUser(req);
  const b = await readBody(req);
  const seconds = Number(b.seconds);
  if (!Number.isFinite(seconds) || seconds < 0) throw new ApiError("seconds required", 422);
  const deviceId = req.headers.get("x-device-id") ?? (typeof b.deviceId === "string" ? b.deviceId : null);
  if (!user && !deviceId) throw new ApiError("Unauthorized", 401);
  // Cap forged device ids — short random strings only.
  const safeDevice =
    deviceId && /^[A-Za-z0-9._:-]{8,128}$/.test(deviceId) ? deviceId.slice(0, 128) : null;
  if (!user && !safeDevice) throw new ApiError("Unauthorized", 401);
  const result = await recordView({ storyId: id, userId: user?.id, deviceId: safeDevice, seconds });
  return json({ ok: true, ...result });
});
