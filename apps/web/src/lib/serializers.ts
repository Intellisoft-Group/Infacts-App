import type { Prisma, User } from "@prisma/client";
import { prisma } from "./prisma";
import { localizedLabel } from "./langs";
import { feedDisplayName } from "./feed-label";
import { cardPlacePin, normalizeLocationLevel } from "./location-labels";
import { fitCardEdition } from "./card-budget";
import { stripInvisibleChars } from "./ingest/summary";
import { readerHeroUrl } from "./ingest/images";
import { publicMediaUrl } from "./media-url";
import { wordCount } from "./api";
import { normalizeLeadFields } from "./ad-creative";

const locationPinInclude = {
  select: {
    id: true,
    name: true,
    level: true,
    postalCode: true,
    parent: {
      select: {
        id: true,
        name: true,
        level: true,
        parent: {
          select: {
            id: true,
            name: true,
            level: true,
            parent: { select: { id: true, name: true, level: true } },
          },
        },
      },
    },
  },
} as const;

export const storyInclude = {
  category: true,
  location: locationPinInclude,
  sourceFeed: { include: { publisher: { select: { id: true, name: true } } } },
  author: { include: { staff: { include: { role: true } } } },
  editions: true,
} satisfies Prisma.StoryInclude;

export type StoryFull = Prisma.StoryGetPayload<{ include: typeof storyInclude }>;

export type UserWithStaff = User & {
  staff?: {
    active: boolean;
    districtScope: string | null;
    role: { id: string; name: string; permissions?: { area: string; level: string }[] };
  } | null;
  applications?: { status: string; updatedAt: Date }[];
};

export function serializeUser(u: UserWithStaff) {
  const latestApp = [...(u.applications ?? [])].sort(
    (a, b) => b.updatedAt.getTime() - a.updatedAt.getTime()
  )[0];
  const nameTrim = (u.name ?? "").trim();
  const needsProfile = !u.guest && (!nameTrim || !u.gender);
  return {
    id: u.id,
    phone: u.phone,
    email: u.email,
    name: u.name,
    gender: u.gender ?? null,
    profileCompletedAt: u.profileCompletedAt ?? null,
    needsProfile,
    avatarUrl: u.avatarUrl,
    kind: u.kind,
    language: u.language,
    darkMode: u.darkMode,
    guest: u.guest,
    locationId: u.locationId,
    topics: u.topics,
    onDuty: u.onDuty,
    verifiedStaff: u.verifiedStaff,
    contributorId: u.contributorId,
    createdAt: u.createdAt,
    applicationStatus: latestApp?.status ?? null,
    ...(u.staff
      ? {
          staff: {
            active: u.staff.active,
            districtScope: u.staff.districtScope,
            role: { id: u.staff.role.id, name: u.staff.role.name },
            permissions: Object.fromEntries(
              (u.staff.role.permissions ?? []).map((p) => [p.area, p.level])
            ),
          },
        }
      : {}),
  };
}

function absoluteMediaUrl(url: string | null | undefined) {
  return publicMediaUrl(url);
}

export function serializeStory(
  s: StoryFull,
  flags?: { liked?: boolean; disliked?: boolean; saved?: boolean },
  language?: string | null
) {
  const catName = s.category
    ? localizedLabel(language, {
        en: s.category.nameEn,
        te: s.category.nameTe,
        hi: s.category.nameHi,
        fallback: s.category.nameEn,
      })
    : null;
  return {
    id: s.id,
    kind: s.kind,
    status: s.status,
    origin: s.origin,
    reach: s.reach,
    breaking: s.breaking,
    // Brand cover is a client fallback only — never the story's main hero URL.
    heroUrl: absoluteMediaUrl(readerHeroUrl(s.heroUrl, s.imageOrigin)),
    videoUrl: s.videoUrl,
    // Only desk/contributor-set links surface to Reader; AUTO ingest leaves this null.
    sourceUrl: s.sourceUrl?.trim() || null,
    /** Compact feed-card pin (e.g. "Guntur · Guntur"), no PIN. */
    locationName: cardPlacePin(s.location) ?? null,
    autoScore: s.autoScore,
    imageOrigin: s.imageOrigin,
    summaryMethod: s.summaryMethod,
    translationProvider: s.translationProvider,
    publishedAt: s.publishedAt,
    scheduledAt: s.scheduledAt,
    createdAt: s.createdAt,
    viewCount: s.viewCount,
    likeCount: s.likeCount,
    dislikeCount: s.dislikeCount ?? 0,
    commentCount: s.commentCount ?? 0,
    saveCount: s.saveCount,
    shareCount: s.shareCount,
    categoryName: catName,
    category: s.category
      ? {
          id: s.category.id,
          slug: s.category.slug,
          name: catName,
          nameEn: s.category.nameEn,
          nameTe: s.category.nameTe,
          nameHi: s.category.nameHi,
          }
      : null,
    location: s.location
      ? {
          id: s.location.id,
          name: s.location.name,
          level: normalizeLocationLevel(s.location.level),
          postalCode: s.location.postalCode ?? null,
          shortLabel: cardPlacePin(s.location) ?? s.location.name,
        }
      : null,
    sourceFeed: s.sourceFeed
      ? {
          id: s.sourceFeed.id,
          name: feedDisplayName(s.sourceFeed) ?? s.sourceFeed.name,
          section: s.sourceFeed.name,
          publisher: s.sourceFeed.publisher
            ? { id: s.sourceFeed.publisher.id, name: s.sourceFeed.publisher.name }
            : null,
          trusted: s.sourceFeed.trusted,
        }
      : null,
    author: s.author
      ? {
          id: s.author.id,
          name: s.author.name,
          avatarUrl: s.author.avatarUrl,
          verifiedStaff: s.author.verifiedStaff,
          kind: s.author.kind,
          designation:
            s.author.staff?.role?.name ??
            (s.author.kind === "CONTRIBUTOR" ? "Contributor" : null),
        }
      : null,
    editions: s.editions.map((e) => {
      // Strip ZWSP/ZWNJ so old app builds never render mid-word “breaks”.
      const fitted = fitCardEdition(
        stripInvisibleChars(e.headline),
        stripInvisibleChars(e.body),
        { language: e.language },
      );
      return {
        language: e.language,
        headline: stripInvisibleChars(fitted.headline),
        body: stripInvisibleChars(fitted.body),
        wordCount: wordCount(fitted.body),
      };
    }),
    ...(flags
      ? { liked: !!flags.liked, disliked: !!flags.disliked, saved: !!flags.saved }
      : {}),
  };
}

export async function userFlags(userId: string | undefined, storyIds: string[]) {
  const liked = new Set<string>();
  const disliked = new Set<string>();
  const saved = new Set<string>();
  if (!userId || storyIds.length === 0) return { liked, disliked, saved };
  const [likes, saves] = await Promise.all([
    prisma.storyLike.findMany({
      where: { userId, storyId: { in: storyIds } },
      select: { storyId: true, kind: true },
    }),
    prisma.storySave.findMany({ where: { userId, storyId: { in: storyIds } }, select: { storyId: true } }),
  ]);
  likes.forEach((l) => {
    if (l.kind === "DISLIKE") disliked.add(l.storyId);
    else liked.add(l.storyId);
  });
  saves.forEach((l) => saved.add(l.storyId));
  return { liked, disliked, saved };
}

export async function serializeStories(stories: StoryFull[], userId?: string, language?: string | null) {
  const { liked, disliked, saved } = await userFlags(
    userId,
    stories.map((s) => s.id)
  );
  return stories.map((s) =>
    serializeStory(
      s,
      userId
        ? { liked: liked.has(s.id), disliked: disliked.has(s.id), saved: saved.has(s.id) }
        : undefined,
      language
    )
  );
}

export type AdLike = {
  id: string;
  headline: string | null;
  body: string | null;
  imageUrl: string | null;
  ctaUrl: string | null;
  ctaLabel?: string | null;
  format?: string;
  sponsor?: string | null;
  advertiser?: { name?: string | null } | null;
};

type AdCreativeLike = {
  videoUrl?: string;
  durationSec?: number;
  posterUrl?: string;
  tiles?: Array<{ title?: string; name?: string; imageUrl?: string; price?: string; url?: string }>;
  phone?: string;
  whatsapp?: string;
  mapsUrl?: string;
  hours?: string;
  fields?: unknown;
  consentText?: string;
  thankYou?: string;
};

function normalizeCreative(raw: unknown): AdCreativeLike | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  return raw as AdCreativeLike;
}

export function serializeAd(a: AdLike & { creative?: unknown }) {
  const creative = normalizeCreative(a.creative);
  const tiles = (creative?.tiles ?? []).map((t) => ({
    name: (t.title || t.name || "").trim(),
    title: (t.title || t.name || "").trim(),
    price: t.price ?? "",
    imageUrl: t.imageUrl ?? null,
    url: t.url ?? null,
  }));
  // Plain seconds string; reader formats with a single "s" suffix.
  const duration =
    creative?.durationSec != null && Number.isFinite(Number(creative.durationSec))
      ? String(Math.round(Number(creative.durationSec)))
      : null;
  const leadDefs = normalizeLeadFields(creative?.fields);
  const leadFields = leadDefs.length
    ? leadDefs.map((f) => ({ key: f.key, label: f.label, required: !!f.required }))
    : null;
  return {
    id: a.id,
    kind: "sponsored" as const,
    headline: a.headline ?? "",
    body: a.body ?? "",
    imageUrl: a.imageUrl ?? creative?.posterUrl ?? null,
    ctaUrl: a.ctaUrl,
    ctaLabel: a.ctaLabel ?? null,
    format: a.format ?? "SPONSORED_CARD",
    sponsor: a.sponsor ?? a.advertiser?.name ?? null,
    creative: creative
      ? { ...creative, fields: leadDefs.length ? leadDefs : creative.fields }
      : null,
    // Flat aliases for Reader FeedItem.fromJson
    tiles,
    duration,
    videoUrl: creative?.videoUrl ?? null,
    phone: creative?.phone ?? null,
    whatsapp: creative?.whatsapp ?? null,
    mapsUrl: creative?.mapsUrl ?? null,
    hours: creative?.hours ?? null,
    leadFields,
    consentText: creative?.consentText ?? null,
    thankYou: creative?.thankYou ?? null,
    // Hours only — Reader chip already labels SPONSORED.
    subline: creative?.hours?.trim() ? creative.hours.trim() : null,
  };
}

/** Prefer requested lang if filled; otherwise first filled edition (do not force English). */
export function bestEdition<E extends { language: string; headline: string; body: string }>(
  s: { editions: E[] },
  lang?: string | null
): E | undefined {
  const filled = (e: E) => !!(e.headline?.trim() || e.body?.trim());
  if (lang) {
    const hit = s.editions.find((e) => e.language === lang && filled(e));
    if (hit) return hit;
  }
  return s.editions.find(filled) ?? s.editions[0];
}
