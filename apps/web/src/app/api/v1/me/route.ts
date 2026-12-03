import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { ApiError, readBody, requireUser, str, wrap } from "@/lib/http";
import { loadUserWithStaff } from "@/lib/session";
import { serializeUser, type UserWithStaff } from "@/lib/serializers";
import { isProductLang, normalizeProductLang } from "@/lib/langs";
import { resolveNewsPlaceId } from "@/lib/locations";

export const GET = wrap(async (req) => {
  const u = await requireUser(req);
  const full = await loadUserWithStaff(u.id);
  return json({ user: serializeUser(full as UserWithStaff) });
});

export const PATCH = wrap(async (req) => {
  const u = await requireUser(req);
  const b = await readBody(req);
  const data: Record<string, unknown> = {};
  if (b.name !== undefined) data.name = str(b.name, 80) ?? null;
  if (b.avatarUrl !== undefined) data.avatarUrl = str(b.avatarUrl, 500) ?? null;
  if (b.email !== undefined) {
    const email = str(b.email, 120)?.toLowerCase();
    if (email) {
      const clash = await prisma.user.findFirst({ where: { email, NOT: { id: u.id } } });
      if (clash) throw new ApiError("Email already in use", 409);
    }
    data.email = email ?? null;
  }
  if (b.language !== undefined) {
    const l = str(b.language, 5);
    if (l && !isProductLang(l)) throw new ApiError("Unsupported language", 422);
    if (l) data.language = normalizeProductLang(l);
  }
  if (typeof b.darkMode === "boolean") data.darkMode = b.darkMode;
  if (b.locationId !== undefined) {
    if (b.locationId) {
      const loc = await prisma.location.findUnique({ where: { id: String(b.locationId) } });
      if (!loc) throw new ApiError("Unknown location", 422);
      // PINCODE is search-only — store town/mandal/district/state (never PIN).
      const newsId = await resolveNewsPlaceId(loc.id);
      if (!newsId) throw new ApiError("Pick a town/village, mandal, district, or state", 422);
      data.locationId = newsId;
    } else data.locationId = null;
  }
  if (Array.isArray(b.topics)) data.topics = b.topics.filter((t: unknown) => typeof t === "string").slice(0, 30);

  // Profile fields first — FCM upsert must not block language/location saves.
  await prisma.user.update({ where: { id: u.id }, data });

  if (typeof b.fcmToken === "string" && b.fcmToken) {
    const onFeed =
      typeof b.onFeed === "boolean"
        ? b.onFeed
        : typeof b.activeOnFeed === "boolean"
          ? b.activeOnFeed
          : undefined;
    const feedStamp =
      onFeed === true ? new Date() : onFeed === false ? null : undefined;
    try {
      await prisma.fcmToken.upsert({
        where: { token: b.fcmToken },
        update: {
          userId: u.id,
          platform: str(b.platform, 20) ?? "android",
          ...(feedStamp !== undefined ? { activeOnFeedAt: feedStamp } : {}),
        },
        create: {
          token: b.fcmToken,
          userId: u.id,
          platform: str(b.platform, 20) ?? "android",
          activeOnFeedAt: feedStamp === undefined ? null : feedStamp,
        },
      });
    } catch (e) {
      console.warn("[me] fcmToken upsert failed", (e as Error)?.message ?? e);
    }
  }

  const full = await loadUserWithStaff(u.id);
  return json({ user: serializeUser(full as UserWithStaff) });
});
