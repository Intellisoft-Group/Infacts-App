import type { UserGender } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { ApiError, readBody, requireUser, str, wrap } from "@/lib/http";
import { loadUserWithStaff } from "@/lib/session";
import { serializeUser, type UserWithStaff } from "@/lib/serializers";
import { isProductLang, normalizeProductLang } from "@/lib/langs";
import { resolveNewsPlaceId } from "@/lib/locations";

const GENDERS = new Set<UserGender>(["MALE", "FEMALE", "OTHER", "PREFER_NOT_TO_SAY"]);

export const GET = wrap(async (req) => {
  const u = await requireUser(req);
  const full = await loadUserWithStaff(u.id);
  return json({ user: serializeUser(full as UserWithStaff) });
});

export const PATCH = wrap(async (req) => {
  const u = await requireUser(req);
  const b = await readBody(req);
  const data: Record<string, unknown> = {};
  if (b.name !== undefined) {
    const name = str(b.name, 80)?.trim() ?? null;
    if (name !== null && name.length > 0 && name.length < 2) {
      throw new ApiError("Name must be at least 2 characters", 422);
    }
    data.name = name;
  }
  if (b.gender !== undefined) {
    if (u.guest) throw new ApiError("Sign in with phone to save your profile", 403);
    const raw = String(b.gender || "").toUpperCase();
    if (!GENDERS.has(raw as UserGender)) throw new ApiError("Invalid gender", 422);
    data.gender = raw as UserGender;
  }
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

  // Completing name + gender stamps profileCompletedAt (phone readers only).
  const nextName =
    data.name !== undefined ? (data.name as string | null) : u.name;
  const nextGender =
    data.gender !== undefined ? (data.gender as UserGender | null) : u.gender;
  if (
    !u.guest &&
    !u.profileCompletedAt &&
    typeof nextName === "string" &&
    nextName.trim().length >= 2 &&
    nextGender
  ) {
    data.profileCompletedAt = new Date();
  }

  // Any FCM / presence contact from the installed app → durable lastSeenAt.
  const hasFcm = typeof b.fcmToken === "string" && !!b.fcmToken;
  const hasPresence =
    typeof b.onFeed === "boolean" || typeof b.activeOnFeed === "boolean";
  if (hasFcm || hasPresence) {
    data.lastSeenAt = new Date();
  }

  // Profile fields first — FCM upsert must not block language/location saves.
  await prisma.user.update({ where: { id: u.id }, data });

  let fcmError: string | null = null;
  if (hasFcm) {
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
        where: { token: b.fcmToken as string },
        update: {
          userId: u.id,
          platform: str(b.platform, 20) ?? "android",
          ...(feedStamp !== undefined ? { activeOnFeedAt: feedStamp } : {}),
        },
        create: {
          token: b.fcmToken as string,
          userId: u.id,
          platform: str(b.platform, 20) ?? "android",
          activeOnFeedAt: feedStamp === undefined ? null : feedStamp,
        },
      });
    } catch (e) {
      fcmError = (e as Error)?.message ?? "fcm upsert failed";
      console.warn("[me] fcmToken upsert failed", fcmError);
    }
  }

  const full = await loadUserWithStaff(u.id);
  return json({
    user: serializeUser(full as UserWithStaff),
    ...(typeof b.fcmToken === "string" && b.fcmToken
      ? fcmError
        ? { fcmOk: false, fcmError }
        : { fcmOk: true }
      : {}),
  });
});
