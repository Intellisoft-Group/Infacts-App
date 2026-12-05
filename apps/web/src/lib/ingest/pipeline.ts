import type { Prisma, Reach, StoryOrigin, StoryStatus } from "@prisma/client";
import { prisma } from "../prisma";
import { cleanEditions, LANGUAGES } from "../stories";
import { authorIdForCategory } from "../desk-authors";
import { buildPunchySummary } from "./summary-ai";
import { organizeStory } from "./organize";
import { extractPlaceHints } from "./extract-place-hints";
import { resolveStoryImage } from "./images";
import { mediaGeoFromLocation } from "../media-geo";
import { resolveNewsPlaceId } from "../locations";
import { reachForLevel } from "./place-resolve";
import { canonicalUrl, fetchFeedItems, fingerprint } from "./rss";
import {
  cardNeedsQuarantine,
  isNearDuplicateHeadline,
  looksAstrologyFeed,
  looksExclusiveItem,
  looksFabricatedItem,
  stripLeadMetadata,
  whitespaceWordCount,
} from "./summary";
import { hasNativeScript, isNativeCard, matchesFeedLanguage } from "./language-match";
import { fetchArticleLead } from "./article-text";
import { slimStaleIngestBodies, withIngestSlimmed } from "./slim";
import { allocateNextAutoSlot } from "./publish-slots";

type FeedRow = {
  id: string;
  name: string;
  feedUrl: string;
  language: string;
  categoryId: string | null;
  locationId: string | null;
  reach: "LOCAL" | "DISTRICT" | "STATE" | "NATIONAL";
  trusted: boolean;
  autoPublish: boolean;
  attachSourceUrl?: boolean;
  pollMinutes: number;
  searchImageFallback: boolean;
  lastFetchedAt?: Date | null;
};

function dueBefore(minutes: number) {
  return new Date(Date.now() - minutes * 60_000);
}

function domainOf(url: string) {
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

function normalizeLang(code: string | null | undefined) {
  const lang = (code || "en").toLowerCase();
  return (LANGUAGES as readonly string[]).includes(lang) ? lang : null;
}

function isProductLanguage(code: string | null | undefined): code is string {
  return normalizeLang(code) != null;
}

function envInt(name: string, fallback: number) {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

/**
 * Max new IngestItems per feed poll.
 * Sized so a full ~24h RSS batch can enter (sitemaps still capped to avoid floods).
 */
function ingestCreateCap(firstPoll: boolean) {
  return firstPoll ? envInt("INGEST_FIRST_POLL_CAP", 30) : envInt("INGEST_CREATE_CAP", 25);
}

/** Skip feed items older than this many hours when source date is known (full day window). */
function ingestMaxAgeMs() {
  return envInt("INGEST_MAX_AGE_HOURS", 24) * 60 * 60 * 1000;
}

function isSitemapLikePayload(payload: Record<string, unknown> | undefined) {
  const kind = String(payload?.kind || "");
  return kind === "news_sitemap" || kind === "sitemap" || kind === "json_feed";
}

export async function ingestFeed(feed: FeedRow) {
  // Product languages only (en/te/hi) — skip ta/kn/etc. so Sarvam is not billed.
  const rawLang = (feed.language || "").toLowerCase();
  if (!(LANGUAGES as readonly string[]).includes(rawLang)) {
    console.info(`[ingest] skip unsupported language feed=${feed.name} lang=${feed.language}`);
    await prisma.sourceFeed.update({
      where: { id: feed.id },
      data: { lastFetchedAt: new Date(), lastError: `unsupported_language:${feed.language}` },
    });
    return 0;
  }
  const items = await fetchFeedItems(feed.feedUrl);
  const firstPoll = !feed.lastFetchedAt;
  const createCap = ingestCreateCap(firstPoll);
  const maxAgeMs = ingestMaxAgeMs();
  const now = Date.now();
  let created = 0;
  let skippedOld = 0;
  for (const item of items) {
    if (created >= createCap) break;
    const url = canonicalUrl(item.url);
    if (!url) continue;
    const sitemapLike = isSitemapLikePayload(item.payload);
    // Latest-only: sitemaps without a date are skipped (too easy to pull old URLs).
    if (sitemapLike && !item.publishedAt) {
      skippedOld += 1;
      continue;
    }
    // Freshness gate: dated items older than max age never enter the queue.
    if (item.publishedAt && now - item.publishedAt.getTime() > maxAgeMs) {
      skippedOld += 1;
      continue;
    }
    // URL-first: title may be thin for plain sitemaps until article fetch.
    const title = (item.title || "").trim() || url;
    // Leave columnist / sponsored / exclusive partner copy out of automation.
    if (looksExclusiveItem(title, url)) continue;
    // Skip obvious AI-slop / fake / astrology filler before we queue it.
    if (looksFabricatedItem(title, item.body || item.summary, url)) continue;
    // Keep te/hi RSS native. Sitemap/JSON rows may use Latin slugs — processIngestItem
    // still requires a native card body before publish.
    if (
      !sitemapLike &&
      !matchesFeedLanguage(feed.language, title, item.body || item.summary)
    ) {
      continue;
    }
    // News sitemap with native titles still prefer language match when possible.
    if (
      sitemapLike &&
      item.payload?.kind === "news_sitemap" &&
      title !== url &&
      (feed.language || "en") !== "en" &&
      title.length > 8 &&
      !hasNativeScript(title, feed.language)
    ) {
      continue;
    }
    const domain = domainOf(url) ?? "unknown";
    const fp = fingerprint(domain, title, item.publishedAt);
    const exists = await prisma.ingestItem.findUnique({
      where: { dedupeFingerprint: fp },
      select: { id: true },
    });
    if (exists) continue;
    // Also dedupe by canonical URL already ingested for this feed.
    const urlHit = await prisma.ingestItem.findFirst({
      where: { sourceFeedId: feed.id, canonicalUrl: url },
      select: { id: true },
    });
    if (urlHit) continue;
    // Near-dupe: same title+domain within 24h (catches cross-day republishes).
    const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
    if (title && title !== url) {
      const near = await prisma.ingestItem.findFirst({
        where: {
          sourceDomain: domain,
          rawTitle: title,
          createdAt: { gte: dayAgo },
        },
        select: { id: true },
      });
      if (near) continue;
    }
    await prisma.ingestItem.create({
      data: {
        sourceFeedId: feed.id,
        sourceGuid: item.guid || url,
        canonicalUrl: url,
        sourceUrl: url,
        dedupeFingerprint: fp,
        sourceDomain: domainOf(url),
        language: feed.language || "en",
        rawTitle: title,
        rawBody: item.body || null,
        rawSummary: item.summary || null,
        publishedAt: item.publishedAt,
        sourceImageUrl: item.imageUrl,
        sourcePayload: item.payload as unknown as object,
      },
    });
    created += 1;
  }
  await prisma.sourceFeed.update({
    where: { id: feed.id },
    data: { lastFetchedAt: new Date(), lastError: null },
  });
  if (skippedOld || firstPoll) {
    console.log(
      `[ingest] ${feed.name}: created=${created}/${createCap} firstPoll=${firstPoll} skippedOld=${skippedOld}`
    );
  }
  return created;
}

export async function ingestDueFeeds(limit = 40) {
  const allFeeds = await prisma.sourceFeed.findMany({
    where: { active: true },
    orderBy: { updatedAt: "asc" },
    take: Math.max(limit * 3, limit),
    include: { category: { select: { slug: true } } },
  });
  // Never poll astrology-section feeds (any publisher).
  const eligible = allFeeds.filter(
    (feed) =>
      feed.category?.slug !== "astrology" &&
      !looksAstrologyFeed(feed.name, feed.feedUrl),
  );
  const feeds = eligible
    .filter((feed) => !feed.lastFetchedAt || feed.lastFetchedAt <= dueBefore(feed.pollMinutes))
    .slice(0, limit);
  let total = 0;
  for (const feed of feeds as FeedRow[]) {
    try {
      total += await ingestFeed(feed);
    } catch (e) {
      await prisma.sourceFeed.update({
        where: { id: feed.id },
        data: { lastFetchedAt: new Date(), lastError: (e as Error).message.slice(0, 1000) },
      });
    }
  }
  return { feeds: feeds.length, created: total };
}

export async function processIngestItem(id: string) {
  const item = await prisma.ingestItem.findUniqueOrThrow({
    where: { id },
    include: {
      sourceFeed: { include: { publisher: { select: { name: true } } } },
      story: { include: { editions: true } },
    },
  });

  const rawLang = (item.language || item.sourceFeed.language || "").toLowerCase();
  if (!isProductLanguage(rawLang)) {
    await prisma.ingestItem.update({
      where: { id: item.id },
      data: withIngestSlimmed({
        ingestStatus: "SKIPPED",
        publishStatus: "SKIPPED",
        processedAt: new Date(),
        lastError: `unsupported_language:${rawLang || "unknown"}`,
        attempts: { increment: 1 },
      }),
    });
    return { storyId: item.story?.id ?? null, published: false };
  }
  if ((item.attempts ?? 0) >= 3 && item.ingestStatus === "FAILED") {
    await prisma.ingestItem.update({
      where: { id: item.id },
      data: withIngestSlimmed({
        ingestStatus: "SKIPPED",
        publishStatus: "SKIPPED",
        processedAt: new Date(),
        lastError: `max_attempts:${(item.lastError || "failed").slice(0, 200)}`,
        attempts: { increment: 1 },
      }),
    });
    return { storyId: item.story?.id ?? null, published: false };
  }
  const language = rawLang;

  // Article page: multi-para excerpt for Sarvam; placeText for geo; RSS as fallback.
  let rawTitle = item.rawTitle;
  let rawBody = item.rawBody ?? "";
  let placeBody = rawBody;
  const articleUrl = item.sourceUrl || item.canonicalUrl;
  const lead = await fetchArticleLead(articleUrl, language);
  const summarizeSource =
    lead.summarizeText || lead.placeText || lead.firstParagraph || null;
  if (summarizeSource) {
    rawBody = summarizeSource;
  }
  if (lead.placeText) {
    placeBody = lead.placeText;
  } else if (lead.firstParagraph) {
    placeBody = lead.firstParagraph;
  } else if (summarizeSource) {
    placeBody = summarizeSource;
  }
  if (lead.title) {
    // Prefer page title when it matches feed language (or English feed)
    if (language === "en" || hasNativeScript(lead.title, language) || !hasNativeScript(rawTitle, language)) {
      rawTitle = lead.title;
    }
  }
  rawTitle = stripLeadMetadata(rawTitle);

  if (!matchesFeedLanguage(language, rawTitle, rawBody)) {
    await prisma.ingestItem.update({
      where: { id: item.id },
      data: withIngestSlimmed({
        ingestStatus: "SKIPPED",
        publishStatus: "SKIPPED",
        processedAt: new Date(),
        lastError: `language_mismatch: feed=${language} no usable first paragraph`,
        attempts: { increment: 1 },
      }),
    });
    return { storyId: item.story?.id ?? null, published: false };
  }

  if (looksFabricatedItem(rawTitle, rawBody, articleUrl)) {
    await prisma.ingestItem.update({
      where: { id: item.id },
      data: withIngestSlimmed({
        ingestStatus: "SKIPPED",
        publishStatus: "SKIPPED",
        processedAt: new Date(),
        lastError: "fabricated_or_ai_junk",
        attempts: { increment: 1 },
      }),
    });
    return { storyId: item.story?.id ?? null, published: false };
  }

  // Thin / menu-like body after article fetch — do not spend Sarvam tokens (~90 words).
  const bodyWords = whitespaceWordCount(rawBody || "");
  if (bodyWords < 90) {
    await prisma.ingestItem.update({
      where: { id: item.id },
      data: withIngestSlimmed({
        ingestStatus: "SKIPPED",
        publishStatus: "SKIPPED",
        processedAt: new Date(),
        lastError: `insufficient_article_text:words=${bodyWords}`,
        attempts: { increment: 1 },
      }),
    });
    return { storyId: item.story?.id ?? null, published: false };
  }

  // Server Location tree candidates so Sarvam picks primaryPlace from our hierarchy.
  // Cap 6 for the model prompt (summary-ai also slices); organize re-extracts separately.
  const candidatePlaces = await extractPlaceHints(
    rawTitle,
    (placeBody || rawBody).slice(0, 8000),
    6,
    [],
    item.sourceFeed.locationId,
  );

  // Recent same-language cards (live + drip queue) for cross-feed duplicate detect.
  const since = new Date(Date.now() - 48 * 60 * 60 * 1000);
  const recentRows = await prisma.storyEdition.findMany({
    where: {
      language,
      headline: { not: "" },
      story: {
        OR: [
          { status: "PUBLISHED", publishedAt: { gte: since } },
          { status: "SCHEDULED", scheduledAt: { gte: since } },
        ],
      },
    },
    orderBy: { story: { publishedAt: "desc" } },
    take: 24,
    select: { headline: true },
  });
  const recentHeadlines = recentRows.map((r) => r.headline).filter(Boolean);

  // Cheap skip before Sarvam when raw title already matches a live/queued card.
  if (isNearDuplicateHeadline(rawTitle, recentHeadlines)) {
    await prisma.ingestItem.update({
      where: { id: item.id },
      data: withIngestSlimmed({
        ingestStatus: "SKIPPED",
        publishStatus: "SKIPPED",
        summarizeStatus: "SKIPPED",
        processedAt: new Date(),
        lastError: "duplicate_of_recent",
        attempts: { increment: 1 },
      }),
    });
    console.info(`[ingest] skip duplicate_title item=${item.id} title="${rawTitle.slice(0, 60)}"`);
    return { storyId: item.story?.id ?? null, published: false };
  }

  // Do not send recentHeadlines to Sarvam — local Jaccard dedupe only (cheaper input).
  const punchyResult = await buildPunchySummary({
    language,
    title: rawTitle,
    body: rawBody,
    summary: rawBody,
    candidatePlaces,
  });
  if (!punchyResult.ok) {
    const reason = punchyResult.reason || "summarize_failed";
    const nextAttempts = (item.attempts ?? 0) + 1;
    // Transient Sarvam/API failures: keep rawBody and mark FAILED so processPending can retry (max 3).
    const transient =
      /sarvam (timeout|network error|http 5\d\d)|missing SARVAM_API_KEY|sarvam unusable JSON/i.test(
        reason,
      );
    if (transient && nextAttempts < 3) {
      await prisma.ingestItem.update({
        where: { id: item.id },
        data: {
          ingestStatus: "FAILED",
          summarizeStatus: "FAILED",
          lastError: `summarize_failed: ${reason}`.slice(0, 1000),
          attempts: { increment: 1 },
        },
      });
      console.info(`[ingest] summarize retryable item=${item.id} attempts=${nextAttempts} reason=${reason}`);
      return { storyId: item.story?.id ?? null, published: false };
    }
    await prisma.ingestItem.update({
      where: { id: item.id },
      data: withIngestSlimmed({
        ingestStatus: "SKIPPED",
        publishStatus: "SKIPPED",
        summarizeStatus: "FAILED",
        processedAt: new Date(),
        lastError: `summarize_failed: ${reason}`.slice(0, 1000),
        attempts: { increment: 1 },
      }),
    });
    return { storyId: item.story?.id ?? null, published: false };
  }
  const punchy = punchyResult.summary;

  const isDuplicate =
    isNearDuplicateHeadline(punchy.headline, recentHeadlines, { minJaccard: 0.48 }) ||
    isNearDuplicateHeadline(rawTitle, recentHeadlines, { minJaccard: 0.48 });

  if (isDuplicate) {
    await prisma.ingestItem.update({
      where: { id: item.id },
      data: withIngestSlimmed({
        ingestStatus: "SKIPPED",
        publishStatus: "SKIPPED",
        summarizeStatus: "DONE",
        processedAt: new Date(),
        lastError: "duplicate_of_recent",
        attempts: { increment: 1 },
      }),
    });
    console.info(`[ingest] skip duplicate_of_recent item=${item.id} title="${rawTitle.slice(0, 60)}"`);
    return { storyId: item.story?.id ?? null, published: false };
  }

  if (punchy.fabricated) {
    await prisma.ingestItem.update({
      where: { id: item.id },
      data: withIngestSlimmed({
        ingestStatus: "SKIPPED",
        publishStatus: "SKIPPED",
        summarizeStatus: "DONE",
        processedAt: new Date(),
        lastError: "fabricated_or_ai_junk",
        attempts: { increment: 1 },
      }),
    });
    console.info(`[ingest] skip fabricated_or_ai_junk item=${item.id} title="${rawTitle.slice(0, 60)}"`);
    return { storyId: item.story?.id ?? null, published: false };
  }

  // Final guard: Telugu title + English meta body must not become a "Telugu" card
  if (!isNativeCard(language, punchy.headline, punchy.body)) {
    await prisma.ingestItem.update({
      where: { id: item.id },
      data: withIngestSlimmed({
        ingestStatus: "SKIPPED",
        publishStatus: "SKIPPED",
        processedAt: new Date(),
        lastError: `language_mismatch: English/meta body on feed=${language}`,
        attempts: { increment: 1 },
      }),
    });
    return { storyId: item.story?.id ?? null, published: false };
  }

  const quarantine = cardNeedsQuarantine(punchy.headline, punchy.body);
  if (quarantine) {
    await prisma.ingestItem.update({
      where: { id: item.id },
      data: withIngestSlimmed({
        ingestStatus: "SKIPPED",
        publishStatus: "SKIPPED",
        summarizeStatus: "DONE",
        processedAt: new Date(),
        lastError: `quarantine:${quarantine}`,
        attempts: { increment: 1 },
      }),
    });
    console.info(`[ingest] quarantine ${quarantine} item=${item.id}`);
    return { storyId: item.story?.id ?? null, published: false };
  }

  const organized = await organizeStory({
    title: punchy.headline,
    body: punchy.body,
    placeTitle: rawTitle,
    placeBody: placeBody.slice(0, 8000),
    placeHints: punchy.places,
    primaryPlace: punchy.primaryPlace,
    nationalHint: punchy.national,
    categoryHint: punchy.category,
    defaultCategoryId: item.sourceFeed.categoryId,
    defaultLocationId: item.sourceFeed.locationId,
    defaultReach: item.sourceFeed.reach as "LOCAL" | "DISTRICT" | "STATE" | "NATIONAL",
    sourceUrl: item.sourceUrl || item.canonicalUrl,
  });
  console.info(
    `[place] story-pending feed=${item.sourceFeedId} reason=${organized.reason} ` +
      `matched=${organized.matchedName ?? "-"} reach=${organized.reach} loc=${organized.locationId ?? "-"}`,
  );

  // Auto-publish when the feed allows it and we have a category; fuzzy place → NATIONAL.
  // PINCODE is never a story place — resolve to town/mandal/district/state.
  // Never attach feed locationId while leaving reach NATIONAL.
  let locationId: string | null = await resolveNewsPlaceId(organized.locationId);
  let reach: Reach = (organized.reach as Reach) || "NATIONAL";
  if (!locationId && reach !== "NATIONAL" && item.sourceFeed.locationId) {
    locationId = await resolveNewsPlaceId(item.sourceFeed.locationId);
  }
  if (locationId) {
    const loc = await prisma.location.findUnique({
      where: { id: locationId },
      select: { level: true },
    });
    reach = reachForLevel(loc?.level, false) as Reach;
  } else {
    locationId = null;
    reach = "NATIONAL";
  }

  const geo = await mediaGeoFromLocation(locationId, reach);

  const image = await resolveStoryImage({
    sourceImageUrl: item.sourceImageUrl,
    sourceUrl: item.sourceUrl,
    // Mark BRAND_PLACEHOLDER when no source photo — do not bake cover into heroUrl
    allowFallback: true,
    geo,
  });

  // Source-language edition only — Sarvam is used for summarization, not translation.
  const editions = cleanEditions([
    { language, headline: punchy.headline, body: punchy.body },
  ]);
  const deskAuthorId = await authorIdForCategory(organized.categoryId);
  // Solid NATIONAL (no fake feed home) or confident non-ambiguous local place.
  const placeOk =
    !organized.ambiguous &&
    (reach === "NATIONAL" || (!!locationId && organized.confidence >= 0.55));
  const autoScore = Number(
    (
      (placeOk ? 0.55 : 0.2) +
      (organized.categoryId ? 0.15 : 0) +
      (image.heroUrl ? 0.1 : 0) +
      0.05 +
      (organized.confidence >= 0.7 ? 0.1 : 0)
    ).toFixed(2)
  );
  // No desk review gate: autoPublish + category is enough (fuzzy place still goes live as NATIONAL).
  const shouldPublish =
    !!item.sourceFeed.autoPublish && !!organized.categoryId;

  // Already-live stories stay PUBLISHED (reprocess). New autos get staggered SCHEDULED slots.
  const alreadyLive = item.story?.status === "PUBLISHED" && !!item.story.publishedAt;
  const dripSchedule = shouldPublish && !alreadyLive;
  const scheduledAt = dripSchedule ? await allocateNextAutoSlot(language) : null;

  const storyData: Prisma.StoryUncheckedCreateInput & Prisma.StoryUncheckedUpdateInput = {
    origin: "AUTO_RSS" as StoryOrigin,
    status: (alreadyLive ? "PUBLISHED" : dripSchedule ? "SCHEDULED" : "IN_REVIEW") as StoryStatus,
    reach,
    categoryId: organized.categoryId,
    locationId,
    authorId: deskAuthorId,
    sourceFeedId: item.sourceFeedId,
    ingestItemId: item.id,
    // Most feeds omit outbound link; attachSourceUrl feeds (e.g. Repute Today) keep article URL.
    sourceUrl: item.sourceFeed.attachSourceUrl
      ? (articleUrl || item.story?.sourceUrl || null)
      : (item.story?.sourceUrl ?? null),
    heroUrl: image.heroUrl,
    autoScore,
    autoFlags: {
      trusted: item.sourceFeed.trusted,
      autoPublish: item.sourceFeed.autoPublish,
      placeReason: organized.reason,
      matchedName: organized.matchedName,
      ambiguous: organized.ambiguous,
      fallbackImage: image.imageOrigin === "BRAND_PLACEHOLDER",
      summaryMethod: punchy.method,
      drip: dripSchedule,
    },
    summaryMethod: punchy.method,
    translationProvider: "source",
    imageOrigin: image.imageOrigin,
    // NEWS cards always push on go-live (afterPublish ignores false; keep true for desk UI).
    pushOnPublish: true,
    publishedAt: alreadyLive ? item.story!.publishedAt : null,
    scheduledAt: alreadyLive ? null : scheduledAt,
  };

  const story = item.story
    ? await prisma.story.update({ where: { id: item.story.id }, data: storyData })
    : await prisma.story.create({ data: storyData });

  await prisma.storyEdition.deleteMany({ where: { storyId: story.id } });
  if (editions.length) {
    await prisma.storyEdition.createMany({
      data: editions.map((e) => ({
        storyId: story.id,
        language: e.language,
        headline: e.headline,
        body: e.body,
        wordCount: e.wordCount,
      })),
    });
  }

  if (image.heroUrl) {
    const { purgeMediaByStoryProvider } = await import("@/lib/media-cleanup");
    await purgeMediaByStoryProvider(story.id, "bunny");
    await prisma.mediaAsset.create({
      data: {
        url: image.heroUrl,
        objectKey: image.objectKey,
        sourceUrl: image.sourceUrl,
        provider: "bunny",
        mimeType: "image/webp",
        alt: punchy.headline,
        license: image.license,
        attribution: image.attribution,
        storyId: story.id,
      },
    });
  }

  await prisma.ingestItem.update({
    where: { id: item.id },
    data: withIngestSlimmed({
      categoryId: organized.categoryId,
      locationId,
      reach,
      bunnyImageUrl: image.heroUrl,
      bunnyObjectKey: image.objectKey,
      fallbackImageUrl:
        image.imageOrigin === "BRAND_PLACEHOLDER"
          ? item.fallbackImageUrl || "brand/infacts-brand-cover.webp"
          : item.fallbackImageUrl,
      imageOrigin: image.imageOrigin,
      imageLicense: image.license,
      imageAttribution: image.attribution,
      ingestStatus: "DONE",
      organizeStatus: placeOk ? "DONE" : "REVIEW",
      summarizeStatus: "DONE",
      translationStatus: "SKIPPED",
      publishStatus: alreadyLive ? "PUBLISHED" : dripSchedule ? "SCHEDULED" : "IN_REVIEW",
      autoPublishChosen: shouldPublish,
      autoScore,
      processedAt: new Date(),
      lastError: null,
      attempts: { increment: 1 },
      processingLog: {
        placeReason: organized.reason,
        matchedName: organized.matchedName,
        summaryMethod: punchy.method,
        language,
        deskAuthorId,
        scheduledAt: scheduledAt?.toISOString() ?? null,
        slimmed: true,
      },
    }),
  });

  // Drip: afterPublish runs from publishDueStories when the slot fires — not here.
  return { storyId: story.id, published: alreadyLive, scheduled: dripSchedule };
}

function processAutoLimit(explicit?: number) {
  if (explicit != null && Number.isFinite(explicit) && explicit > 0) return Math.floor(explicit);
  return envInt("PROCESS_AUTO_LIMIT", 30);
}

export async function processPendingIngest(limit?: number) {
  const take = processAutoLimit(limit);
  // Drop queued ta/kn/etc. items without calling Sarvam.
  await prisma.ingestItem.updateMany({
    where: {
      OR: [{ ingestStatus: "PENDING" }, { ingestStatus: "FAILED" }],
      language: { notIn: [...LANGUAGES] },
    },
    data: {
      ingestStatus: "SKIPPED",
      publishStatus: "SKIPPED",
      processedAt: new Date(),
      lastError: "unsupported_language",
    },
  });
  const rows = await prisma.ingestItem.findMany({
    where: {
      OR: [{ ingestStatus: "PENDING" }, { ingestStatus: "FAILED" }],
      language: { in: [...LANGUAGES] },
    },
    orderBy: { fetchedAt: "asc" },
    take,
    select: { id: true },
  });
  let processed = 0;
  for (const row of rows) {
    try {
      await processIngestItem(row.id);
      processed += 1;
    } catch (e) {
      // Keep rawBody on FAILED so a later retry can re-summarize.
      await prisma.ingestItem.update({
        where: { id: row.id },
        data: { ingestStatus: "FAILED", lastError: (e as Error).message.slice(0, 1000), attempts: { increment: 1 } },
      });
    }
  }
  // Backfill older processed rows that still hold article text.
  const slimmed = await slimStaleIngestBodies(envInt("INGEST_SLIM_BATCH", 200)).catch(() => ({
    scanned: 0,
    slimmed: 0,
  }));
  return { queued: rows.length, processed, ...slimmed };
}
