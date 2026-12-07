import { readFileSync, existsSync } from "fs";
import path from "path";
import { SignJWT, importPKCS8 } from "jose";
import type { NotificationKind, Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { isBrandCoverUrl } from "./ingest/images";
import { publicMediaUrl } from "./media-url";
import { descendantIds, resolveNewsPlaceId } from "./locations";

type PushPayload = {
  title: string;
  body?: string;
  /** Public CDN URL for notification large image. */
  imageUrl?: string | null;
  data?: Record<string, string>;
};

type ServiceAccount = {
  project_id: string;
  client_email: string;
  private_key: string;
};

type FcmSendResult = {
  attempted: number;
  success: number;
  pruned: number;
  skipped: boolean;
};

let cachedAccount: ServiceAccount | null | undefined;
let cachedAccess: { token: string; expMs: number } | null = null;

/** Brand status icon only — never favicon / desk URL. */
const FCM_BRAND_ICON = "ic_stat_infacts";
const FCM_BRAND_COLOR = "#E8452C";

/** Soft cap for digest bursts only — immediate drip publishes are not throttled. */
function newsThrottleMs() {
  const gap = Number(process.env.AUTO_PUBLISH_GAP_SEC ?? 12);
  const gapMs = Math.max(12, Number.isFinite(gap) ? gap : 12) * 1000;
  // Digest soft throttle tracks drip gap (immediate publishes are not throttled).
  return Math.max(gapMs, 12_000);
}
const DIGEST_WINDOW_MS = 5 * 60 * 1000;
const DIGEST_MIN_COUNT = 3;
const DIGEST_FLUSH_DELAY_MS = 45_000;

/** Per-token last NEWS push time (in-process; multi-instance best-effort). */
const lastNewsPushByToken = new Map<string, number>();

type DigestPending = {
  storyId: string;
  editions: StoryEditionLite[];
  imageUrl?: string | null;
  kind: NotificationKind;
  categorySlug?: string | null;
};

type DigestBucket = {
  startedAt: number;
  stories: DigestPending[];
  timer: ReturnType<typeof setTimeout> | null;
  flushed: boolean;
};

/** Per-language NEWS burst window for digest. */
const digestByLang = new Map<string, DigestBucket>();

function resolveServiceAccountPath(): string | null {
  const fromEnv =
    (process.env.FCM_SERVICE_ACCOUNT_PATH || "").trim() ||
    (process.env.GOOGLE_APPLICATION_CREDENTIALS || "").trim();
  if (fromEnv) return fromEnv;
  // Prefer canonical name; also accept common misnamed copy (*.json.json).
  const candidates = [
    path.join(process.cwd(), "secrets", "firebase-adminsdk.json"),
    path.join(process.cwd(), "secrets", "firebase-adminsdk.json.json"),
  ];
  for (const p of candidates) {
    if (existsSync(p)) return p;
  }
  return null;
}

function loadServiceAccount(): ServiceAccount | null {
  // Only cache a successful load — missing file must re-check (secrets may appear later).
  if (cachedAccount) return cachedAccount;
  const filePath = resolveServiceAccountPath();
  if (!filePath || !existsSync(filePath)) {
    console.warn(
      "[fcm] config missing — no Admin SDK JSON",
      filePath || "secrets/firebase-adminsdk.json (cwd relative)",
    );
    return null;
  }
  try {
    const raw = JSON.parse(readFileSync(filePath, "utf8")) as ServiceAccount;
    if (!raw?.project_id || !raw?.client_email || !raw?.private_key) {
      console.error("[fcm] service account JSON missing project_id/client_email/private_key", filePath);
      return null;
    }
    console.info(`[fcm] config ok path=${filePath} project_id=${raw.project_id}`);
    cachedAccount = raw;
    return raw;
  } catch (e) {
    console.error("[fcm] failed to read service account JSON", filePath, e);
    return null;
  }
}

async function getAccessToken(account: ServiceAccount): Promise<string> {
  const now = Date.now();
  if (cachedAccess && cachedAccess.expMs > now + 60_000) {
    return cachedAccess.token;
  }

  const key = await importPKCS8(account.private_key.replace(/\\n/g, "\n"), "RS256");
  const assertion = await new SignJWT({
    scope: "https://www.googleapis.com/auth/firebase.messaging",
  })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuer(account.client_email)
    .setSubject(account.client_email)
    .setAudience("https://oauth2.googleapis.com/token")
    .setIssuedAt(Math.floor(now / 1000))
    .setExpirationTime(Math.floor(now / 1000) + 3600)
    .sign(key);

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  const json = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    expires_in?: number;
    error?: string;
  };
  if (!res.ok || !json.access_token) {
    throw new Error(`oauth token failed: ${res.status} ${JSON.stringify(json)}`);
  }
  const expiresIn = Number(json.expires_in || 3600);
  cachedAccess = { token: json.access_token, expMs: now + expiresIn * 1000 };
  return json.access_token;
}

/**
 * Only prune tokens that are permanently dead for this device.
 * Do NOT treat SENDER_ID_MISMATCH / INVALID_ARGUMENT as per-token death —
 * those are usually project/payload misconfig and would wipe every FcmToken.
 */
function isInvalidTokenError(status: number, body: unknown): boolean {
  const text = JSON.stringify(body ?? {});
  if (/SENDER_ID_MISMATCH/i.test(text)) {
    console.error(
      "[fcm] SENDER_ID_MISMATCH — Admin SDK project_id must match Reader google-services.json (not pruning tokens)",
    );
    return false;
  }
  if (/INVALID_ARGUMENT/i.test(text) && !/UNREGISTERED|NOT_FOUND/i.test(text)) {
    // Message-level bad payload (e.g. image URL) — keep tokens.
    return false;
  }
  return (
    status === 404 ||
    /UNREGISTERED|NOT_FOUND|INVALID_REGISTRATION|REGISTRATION_TOKEN_NOT_REGISTERED/i.test(text)
  );
}

function notificationImageFields(imageUrl?: string | null) {
  const url = (imageUrl || "").trim();
  if (!url || !/^https?:\/\//i.test(url)) return null;
  return url;
}

/** Absolute https image for FCM + in-app notification data (never leave relative /media paths). */
function absolutePushImage(...candidates: Array<string | null | undefined>): string | null {
  for (const raw of candidates) {
    if (!raw) continue;
    // Brand cover is a UI fallback only — never treat it as the story photo.
    if (isBrandCoverUrl(raw)) continue;
    const abs = publicMediaUrl(raw) || raw.trim();
    if (isBrandCoverUrl(abs)) continue;
    const ok = notificationImageFields(abs);
    if (ok) return ok;
  }
  return null;
}

/** FCM HTTP v1 via Admin SDK JSON. Falls back to legacy FCM_SERVER_KEY if present. */
export async function sendFcmToTokens(tokens: string[], payload: PushPayload): Promise<FcmSendResult> {
  const unique = [...new Set(tokens.filter(Boolean))];
  if (unique.length === 0) {
    return { attempted: 0, success: 0, pruned: 0, skipped: false };
  }

  const account = loadServiceAccount();
  if (account) {
    return sendFcmHttpV1(account, unique, payload);
  }

  const legacyKey = (process.env.FCM_SERVER_KEY || "").trim();
  if (legacyKey) {
    return sendFcmLegacy(legacyKey, unique, payload);
  }

  return { attempted: 0, success: 0, pruned: 0, skipped: true };
}

async function sendFcmHttpV1(
  account: ServiceAccount,
  unique: string[],
  payload: PushPayload
): Promise<FcmSendResult> {
  let success = 0;
  const invalid: string[] = [];
  let accessToken: string;
  try {
    accessToken = await getAccessToken(account);
  } catch (e) {
    console.error("[fcm] access token error", e);
    return { attempted: unique.length, success: 0, pruned: 0, skipped: false };
  }

  const url = `https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`;
  const image = notificationImageFields(payload.imageUrl);
  const data = {
    click_action: "FLUTTER_NOTIFICATION_CLICK",
    ...(image ? { imageUrl: image } : {}),
    ...(payload.data || {}),
  };

  const concurrency = 8;
  for (let i = 0; i < unique.length; i += concurrency) {
    const batch = unique.slice(i, i + concurrency);
    await Promise.all(
      batch.map(async (token) => {
        try {
          const res = await fetch(url, {
            method: "POST",
            headers: {
              Authorization: `Bearer ${accessToken}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              message: {
                token,
                notification: {
                  title: payload.title,
                  ...((payload.body || "").trim()
                    ? { body: (payload.body || "").trim() }
                    : {}),
                  ...(image ? { image } : {}),
                },
                android: {
                  priority: "HIGH",
                  notification: {
                    channelId: "infacts_alerts",
                    sound: "default",
                    icon: FCM_BRAND_ICON,
                    color: FCM_BRAND_COLOR,
                    // REST v1 field is `image` (not imageUrl).
                    ...(image ? { image } : {}),
                  },
                },
                apns: image
                  ? {
                      payload: {
                        aps: {
                          "mutable-content": 1,
                          sound: "default",
                        },
                      },
                      fcm_options: { image },
                    }
                  : {
                      payload: { aps: { sound: "default" } },
                    },
                data,
              },
            }),
          });
          const json = await res.json().catch(() => ({}));
          if (res.ok) {
            success += 1;
            return;
          }
          if (isInvalidTokenError(res.status, json)) {
            invalid.push(token);
          } else {
            console.error("[fcm] v1 send failed", res.status, json);
          }
        } catch (e) {
          console.error("[fcm] v1 network error", e);
        }
      })
    );
  }

  let pruned = 0;
  if (invalid.length) {
    const del = await prisma.fcmToken.deleteMany({ where: { token: { in: invalid } } });
    pruned = del.count;
  }
  return { attempted: unique.length, success, pruned, skipped: false };
}

async function sendFcmLegacy(
  key: string,
  unique: string[],
  payload: PushPayload
): Promise<FcmSendResult> {
  let success = 0;
  const invalid: string[] = [];
  const image = notificationImageFields(payload.imageUrl);
  const chunkSize = 500;
  for (let i = 0; i < unique.length; i += chunkSize) {
    const batch = unique.slice(i, i + chunkSize);
    try {
      const res = await fetch("https://fcm.googleapis.com/fcm/send", {
        method: "POST",
        headers: {
          Authorization: `key=${key}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          registration_ids: batch,
          priority: "high",
          notification: {
            title: payload.title,
            ...((payload.body || "").trim()
              ? { body: (payload.body || "").trim() }
              : {}),
            sound: "default",
            android_channel_id: "infacts_alerts",
            icon: FCM_BRAND_ICON,
            color: FCM_BRAND_COLOR,
            ...(image ? { image } : {}),
          },
          data: {
            click_action: "FLUTTER_NOTIFICATION_CLICK",
            ...(image ? { imageUrl: image } : {}),
            ...(payload.data || {}),
          },
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        success?: number;
        results?: Array<{ error?: string; message_id?: string }>;
      };
      if (!res.ok) {
        console.error("[fcm] legacy send failed", res.status, json);
        continue;
      }
      success += json.success ?? 0;
      (json.results ?? []).forEach((r, idx) => {
        // Do not prune on MismatchSenderId — project/sender mismatch, not a dead token.
        if (r.error === "NotRegistered" || r.error === "InvalidRegistration") {
          invalid.push(batch[idx]);
        } else if (r.error === "MismatchSenderId") {
          console.warn(
            "[fcm] legacy MismatchSenderId — Admin SDK project must match app (not pruning)",
          );
        }
      });
    } catch (e) {
      console.error("[fcm] legacy network error", e);
    }
  }

  let pruned = 0;
  if (invalid.length) {
    const del = await prisma.fcmToken.deleteMany({ where: { token: { in: invalid } } });
    pruned = del.count;
  }
  return { attempted: unique.length, success, pruned, skipped: false };
}

export function fcmConfigured(): boolean {
  return !!(loadServiceAccount() || (process.env.FCM_SERVER_KEY || "").trim());
}

async function tokensForUsers(userIds: string[]) {
  if (userIds.length === 0) return [] as string[];
  const rows = await prisma.fcmToken.findMany({
    where: { userId: { in: userIds } },
    select: { token: true },
  });
  return rows.map((r) => r.token);
}

function asStringData(data?: Prisma.InputJsonValue): Record<string, string> | undefined {
  if (!data || typeof data !== "object" || Array.isArray(data)) return undefined;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(data as Record<string, unknown>)) {
    if (v == null) continue;
    out[k] = typeof v === "string" ? v : String(v);
  }
  return Object.keys(out).length ? out : undefined;
}

/** Desk audience: `all` or `loc:<locationId>` (place + descendants). */
export function parsePushAudience(
  audience: string | null | undefined,
): { kind: "all" } | { kind: "loc"; locationId: string } {
  const raw = (audience || "all").trim();
  if (!raw || raw === "all") return { kind: "all" };
  if (raw.startsWith("loc:")) {
    const id = raw.slice(4).trim();
    if (id) return { kind: "loc", locationId: id };
  }
  return { kind: "all" };
}

/** User.locationId values that should receive a place-scoped Desk push. */
export async function locationIdsForPushAudience(
  audience: string | null | undefined,
): Promise<string[] | null> {
  const parsed = parsePushAudience(audience);
  if (parsed.kind !== "loc") return null;
  const placeId = await resolveNewsPlaceId(parsed.locationId);
  if (!placeId) return [];
  const desc = await descendantIds(placeId);
  return [...new Set([placeId, ...desc])];
}

export async function countPushAudience(audience: string | null | undefined): Promise<number> {
  const locationIds = await locationIdsForPushAudience(audience);
  if (locationIds && locationIds.length === 0) return 0;
  return prisma.user.count({
    where: {
      guest: false,
      kind: "READER",
      ...(locationIds ? { locationId: { in: locationIds } } : {}),
    },
  });
}

/** In-app notification fan-out + FCM push to registered device tokens. */
export async function broadcast(opts: {
  kind: NotificationKind;
  title: string;
  body?: string;
  data?: Prisma.InputJsonValue;
  imageUrl?: string | null;
  limit?: number;
  /** `all` or `loc:<locationId>` — filters both inbox rows and FCM tokens. */
  audience?: string | null;
  /** Skip inbox createMany (retry after claim when inbox already written). */
  skipInbox?: boolean;
}): Promise<{ users: number; attempted: number; success: number; skipped: boolean; pruned: number }> {
  const strData = asStringData(opts.data) || {};
  const imageUrl = absolutePushImage(opts.imageUrl, strData.imageUrl, strData.heroUrl);
  if (imageUrl) strData.imageUrl = imageUrl;
  const notifData: Prisma.InputJsonValue | undefined = Object.keys(strData).length
    ? strData
    : opts.data === undefined
      ? undefined
      : (opts.data as Prisma.InputJsonValue);

  const locationIds = await locationIdsForPushAudience(opts.audience);
  if (locationIds && locationIds.length === 0) {
    console.warn(`[fcm] broadcast audience=${opts.audience} resolved to zero places`);
    return { users: 0, attempted: 0, success: 0, skipped: !fcmConfigured(), pruned: 0 };
  }
  const userWhere: Prisma.UserWhereInput = {
    guest: false,
    kind: "READER",
    ...(locationIds ? { locationId: { in: locationIds } } : {}),
  };

  let users = 0;
  if (!opts.skipInbox) {
    const rows = await prisma.user.findMany({
      where: userWhere,
      select: { id: true },
      take: opts.limit ?? 5000,
    });
    users = rows.length;
    if (rows.length > 0) {
      await prisma.notification.createMany({
        data: rows.map((u) => ({
          userId: u.id,
          kind: opts.kind,
          title: opts.title,
          body: opts.body,
          ...(notifData !== undefined ? { data: notifData } : {}),
        })),
      });
    }
  } else {
    users = await prisma.user.count({ where: userWhere });
  }

  const tokenRows = await prisma.fcmToken.findMany({
    where: {
      user: {
        guest: false,
        kind: "READER",
        ...(locationIds ? { locationId: { in: locationIds } } : {}),
      },
    },
    orderBy: { createdAt: "desc" },
    take: opts.limit ?? 10000,
    select: { token: true },
  });
  const fcm = await sendFcmToTokens(
    tokenRows.map((t) => t.token),
    {
      title: opts.title,
      body: opts.body,
      imageUrl,
      data: Object.keys(strData).length ? strData : undefined,
    }
  );
  if (fcm.skipped) {
    console.warn("[fcm] no service account / FCM_SERVER_KEY — in-app only");
  } else {
    console.info(
      `[fcm] broadcast audience=${opts.audience || "all"} attempted=${fcm.attempted} success=${fcm.success} pruned=${fcm.pruned}`,
    );
  }

  return {
    users,
    attempted: fcm.attempted,
    success: fcm.success,
    skipped: fcm.skipped,
    pruned: fcm.pruned,
  };
}

type PushCampaignRow = {
  id: string;
  title: string;
  body: string;
  storyId: string | null;
  audience: string;
  status: string;
};

/** Send one Desk campaign (manual Send now or scheduled cron). Marks row sent on success. */
export async function sendPushCampaign(row: PushCampaignRow): Promise<{
  attempted: number;
  success: number;
  skipped: boolean;
  pruned: number;
}> {
  // Claim first so concurrent Send now / cron don't double-fan-out.
  const claimed = await prisma.pushCampaign.updateMany({
    where: {
      id: row.id,
      status: { in: ["draft", "scheduled"] },
      sentAt: null,
    },
    data: { status: "sending" },
  });
  const retrying = claimed.count === 0 && row.status === "sending";
  if (claimed.count !== 1 && !retrying) {
    const cur = await prisma.pushCampaign.findUnique({
      where: { id: row.id },
      select: { status: true, sentAt: true, attempted: true, success: true, pruned: true },
    });
    if (cur?.status === "sent" || cur?.sentAt) {
      return {
        attempted: cur.attempted ?? 0,
        success: cur.success ?? 0,
        skipped: false,
        pruned: cur.pruned ?? 0,
      };
    }
    throw new Error(`Push campaign not sendable (status=${cur?.status ?? "missing"})`);
  }

  let imageUrl: string | null = null;
  if (row.storyId) {
    const story = await prisma.story.findUnique({
      where: { id: row.storyId },
      select: { heroUrl: true },
    });
    imageUrl = publicMediaUrl(story?.heroUrl) || null;
  }
  const data: Record<string, string> = {
    campaignId: row.id,
    ...(row.storyId ? { storyId: row.storyId } : {}),
    ...(imageUrl ? { imageUrl } : {}),
  };
  const n = await broadcast({
    kind: row.storyId ? "STORY" : "SYSTEM",
    title: row.title,
    body: row.body,
    imageUrl,
    audience: row.audience,
    data,
    // Retry after a failed FCM attempt must not duplicate inbox rows.
    skipInbox: retrying,
  });
  if (n.skipped) {
    throw new Error("FCM not configured — put secrets/firebase-adminsdk.json on the server");
  }
  // In-app fan-out may succeed with zero FCM tokens (fresh install / no devices yet).
  if (n.success < 1 && n.users < 1) {
    throw new Error(
      `Push failed (attempted=${n.attempted}, success=0, readers=0). Check audience and FcmToken rows.`,
    );
  }
  // On failure above, status stays `sending` so a later retry skips inbox createMany.
  await prisma.pushCampaign.update({
    where: { id: row.id },
    data: {
      status: "sent",
      sentAt: new Date(),
      attempted: n.attempted,
      success: n.success,
      pruned: n.pruned,
    },
  });
  return { attempted: n.attempted, success: n.success, skipped: n.skipped, pruned: n.pruned };
}

/**
 * Cron: send Desk campaigns with scheduledAt <= now.
 * Status `scheduled` (preferred) or legacy `draft` with a due scheduledAt.
 * Also retries stuck `sending` rows (inbox written, FCM failed earlier).
 */
export async function publishDuePushCampaigns(limit = 20): Promise<number> {
  const now = new Date();
  const due = await prisma.pushCampaign.findMany({
    where: {
      OR: [
        {
          status: { in: ["scheduled", "draft"] },
          scheduledAt: { lte: now },
          sentAt: null,
          title: { not: "" },
          body: { not: "" },
        },
        {
          status: "sending",
          sentAt: null,
          title: { not: "" },
          body: { not: "" },
        },
      ],
    },
    orderBy: { scheduledAt: "asc" },
    take: Math.max(1, Math.min(50, limit)),
    select: {
      id: true,
      title: true,
      body: true,
      storyId: true,
      audience: true,
      status: true,
    },
  });
  let sent = 0;
  for (const row of due) {
    try {
      await sendPushCampaign(row);
      sent += 1;
    } catch (e) {
      console.error("[fcm] scheduled push failed", row.id, e);
    }
  }
  if (sent > 0) {
    console.info(`[fcm] publishDuePushCampaigns sent=${sent}`);
  }
  return sent;
}

type StoryEditionLite = { language: string; headline: string; body?: string | null };

function normalizeLang(code: string | null | undefined): string {
  const c = (code || "en").trim().toLowerCase();
  if (c === "te" || c === "hi" || c === "en") return c;
  return "en";
}

/** Headline for [lang] only — no cross-language fallback (user gets their chosen lang only). */
function headlineForLang(
  editions: StoryEditionLite[],
  lang: string,
  breaking: boolean
): string | null {
  const e = editions.find((x) => normalizeLang(x.language) === lang);
  const h = e?.headline?.trim();
  if (!h) return null;
  return breaking ? `Breaking: ${h}` : h;
}

function filterThrottledTokens(tokens: string[], now: number): { send: string[]; skipped: number } {
  const windowMs = newsThrottleMs();
  const send: string[] = [];
  let skipped = 0;
  for (const t of tokens) {
    const last = lastNewsPushByToken.get(t) ?? 0;
    if (now - last < windowMs) {
      skipped += 1;
      continue;
    }
    send.push(t);
  }
  return { send, skipped };
}

function markTokensPushed(tokens: string[], now: number) {
  for (const t of tokens) lastNewsPushByToken.set(t, now);
  // Bound memory
  const windowMs = newsThrottleMs();
  if (lastNewsPushByToken.size > 50_000) {
    for (const [k, v] of lastNewsPushByToken) {
      if (now - v > windowMs * 2) lastNewsPushByToken.delete(k);
    }
  }
}

/**
 * Publish push: one FCM send per user-language group using that language's edition.
 * Users only receive the push for their chosen language (no cross-lang fallback).
 * BREAKING / immediate: send now. Otherwise NEWS digests (3+ in 5m) + throttle (1/2m).
 */
/** Map story category slug → Reader notification topic id (User.topics). */
export function topicForCategorySlug(slug: string | null | undefined): string | null {
  const s = (slug || "").trim().toLowerCase();
  if (!s) return null;
  if (s === "politics" || s === "sports" || s === "business" || s === "entertainment") return s;
  if (s === "cinema") return "entertainment";
  return null;
}

/** Empty topics = all enabled (matches Reader prefs default). */
export function userAllowsTopic(topics: string[] | undefined | null, topic: string | null): boolean {
  if (!topic) return true;
  if (!topics || topics.length === 0) return true;
  const set = new Set(topics.map((t) => t.trim().toLowerCase()).filter(Boolean));
  return set.has(topic.toLowerCase());
}

/** True if user allows any listed topic (or has empty prefs = all on). */
export function userAllowsAnyTopic(
  topics: string[] | undefined | null,
  required: Array<string | null | undefined>,
): boolean {
  const wanted = required.map((t) => (t || "").trim().toLowerCase()).filter(Boolean);
  if (wanted.length === 0) return true;
  if (!topics || topics.length === 0) return true;
  const set = new Set(topics.map((t) => t.trim().toLowerCase()).filter(Boolean));
  return wanted.some((t) => set.has(t));
}

export async function broadcastStoryPush(opts: {
  storyId: string;
  editions: StoryEditionLite[];
  breaking?: boolean;
  /** Skip digest window — send FCM in this process (required for cron / afterPublish). */
  immediate?: boolean;
  kind: NotificationKind;
  data?: Prisma.InputJsonValue;
  imageUrl?: string | null;
  limit?: number;
  /** Story category slug for topic prefs (digests only). */
  categorySlug?: string | null;
}): Promise<{ languages: string[]; attempted: number; success: number; skipped: boolean }> {
  const breaking = !!opts.breaking;
  const imageUrl = absolutePushImage(opts.imageUrl);

  if (breaking || opts.immediate) {
    // Immediate drip / desk publish: everyone with a token (prefs don't mute headline push).
    const result = await sendStoryPushNow({
      ...opts,
      imageUrl,
      breaking,
      applyThrottle: false,
      respectTopics: false,
    });
    return { ...result, skipped: !fcmConfigured() };
  }

  // NEWS: queue into per-language digest windows (edition languages present).
  const langs = [
    ...new Set(
      opts.editions
        .map((e) => normalizeLang(e.language))
        .filter((lang) => headlineForLang(opts.editions, lang, false))
    ),
  ];
  if (langs.length === 0) {
    return { languages: [], attempted: 0, success: 0, skipped: !fcmConfigured() };
  }

  const now = Date.now();
  for (const lang of langs) {
    let bucket = digestByLang.get(lang);
    if (!bucket || now - bucket.startedAt > DIGEST_WINDOW_MS || bucket.flushed) {
      if (bucket?.timer) clearTimeout(bucket.timer);
      bucket = { startedAt: now, stories: [], timer: null, flushed: false };
      digestByLang.set(lang, bucket);
    }
    // Dedupe by storyId (keep latest payload) so re-publish cannot double-queue.
    bucket.stories = bucket.stories.filter((x) => x.storyId !== opts.storyId);
    bucket.stories.push({
      storyId: opts.storyId,
      editions: opts.editions,
      imageUrl,
      kind: opts.kind,
      categorySlug: opts.categorySlug ?? null,
    });

    if (bucket.stories.length >= DIGEST_MIN_COUNT && !bucket.flushed) {
      if (bucket.timer) clearTimeout(bucket.timer);
      bucket.timer = null;
      await flushDigestLang(lang);
      continue;
    }

    if (!bucket.timer && !bucket.flushed) {
      const langKey = lang;
      bucket.timer = setTimeout(() => {
        void flushDigestLang(langKey);
      }, DIGEST_FLUSH_DELAY_MS);
    }
  }

  return { languages: langs, attempted: 0, success: 0, skipped: !fcmConfigured() };
}

/**
 * Flush queued NEWS digests now.
 * Required for short-lived cron (`publish-due`): the 45s setTimeout never runs if the
 * process exits immediately after queueing.
 */
export async function flushPendingStoryDigests(): Promise<void> {
  const langs = [...digestByLang.keys()];
  for (const lang of langs) {
    await flushDigestLang(lang);
  }
}

async function flushDigestLang(lang: string) {
  const bucket = digestByLang.get(lang);
  if (!bucket || bucket.flushed) return;
  // Claim so concurrent flushers skip; restore on send failure.
  bucket.flushed = true;
  if (bucket.timer) {
    clearTimeout(bucket.timer);
    bucket.timer = null;
  }
  // Final dedupe by storyId before send.
  const byId = new Map<string, (typeof bucket.stories)[number]>();
  for (const s of bucket.stories) byId.set(s.storyId, s);
  const stories = [...byId.values()];
  const startedAt = bucket.startedAt;
  digestByLang.delete(lang);
  if (stories.length === 0) return;

  try {
    if (stories.length >= DIGEST_MIN_COUNT) {
      const n = stories.length;
      const last = stories[stories.length - 1];
      // Exact digest language only — never fall back to another edition's headline.
      const headline = headlineForLang(last.editions, lang, false);
      if (!headline) {
        console.warn(`[fcm] digest lang=${lang} count=${n} skipped: no ${lang} headline`);
        return;
      }
      const langEditions = last.editions.filter(
        (e) => normalizeLang(e.language) === lang,
      );
      const data: Prisma.InputJsonValue = {
        storyId: last.storyId,
        digest: "1",
        count: String(n),
        lang,
        ...(last.imageUrl ? { imageUrl: String(last.imageUrl) } : {}),
      };
      console.info(`[fcm] digest lang=${lang} count=${n} title=${headline.slice(0, 80)}`);
      const digestTopics = [
        "weekly_digest",
        ...stories.map((s) => topicForCategorySlug(s.categorySlug)),
      ];
      await sendStoryPushNow({
        storyId: last.storyId,
        editions: langEditions.length ? langEditions : last.editions,
        breaking: false,
        kind: last.kind,
        data,
        imageUrl: last.imageUrl,
        applyThrottle: true,
        // Only users who chose this language — never fan out to other prefs.
        onlyLang: lang,
        // Multi-story: weekly_digest or any story category the user opted into.
        respectTopics: true,
        requiredTopics: digestTopics,
      });
      return;
    }

    // 1–2 stories in window: send individually (throttled), honor category topics.
    for (const s of stories) {
      const langEditions = s.editions.filter(
        (e) => normalizeLang(e.language) === lang,
      );
      if (!headlineForLang(langEditions.length ? langEditions : s.editions, lang, false)) {
        console.warn(`[fcm] digest lang=${lang} story=${s.storyId} skipped: no ${lang} headline`);
        continue;
      }
      await sendStoryPushNow({
        storyId: s.storyId,
        editions: langEditions.length ? langEditions : s.editions,
        breaking: false,
        kind: s.kind,
        data: {
          storyId: s.storyId,
          lang,
          ...(s.imageUrl ? { imageUrl: String(s.imageUrl) } : {}),
        },
        imageUrl: s.imageUrl,
        applyThrottle: true,
        onlyLang: lang,
        respectTopics: true,
        requiredTopic: topicForCategorySlug(s.categorySlug),
      });
    }
  } catch (e) {
    console.error(`[fcm] digest flush failed lang=${lang}`, e);
    const existing = digestByLang.get(lang);
    if (existing && !existing.flushed) {
      for (const s of stories) {
        existing.stories = existing.stories.filter((x) => x.storyId !== s.storyId);
        existing.stories.push(s);
      }
    } else {
      digestByLang.set(lang, {
        startedAt,
        stories: [...stories],
        timer: null,
        flushed: false,
      });
    }
  }
}

async function sendStoryPushNow(opts: {
  storyId: string;
  editions: StoryEditionLite[];
  breaking?: boolean;
  kind: NotificationKind;
  data?: Prisma.InputJsonValue;
  imageUrl?: string | null;
  limit?: number;
  applyThrottle?: boolean;
  forceTitleByLang?: Record<string, string>;
  onlyLang?: string;
  /** When true, honor User.topics for digests (immediate headline push ignores topics). */
  respectTopics?: boolean;
  requiredTopic?: string | null;
  /** If set, user must allow at least one of these topics (overrides single requiredTopic). */
  requiredTopics?: Array<string | null | undefined>;
}): Promise<{ languages: string[]; attempted: number; success: number }> {
  const breaking = !!opts.breaking;
  const data = asStringData(opts.data) || {};
  if (!data.storyId) data.storyId = opts.storyId;
  const imageUrl = absolutePushImage(opts.imageUrl, data.imageUrl, data.heroUrl);
  if (imageUrl) data.imageUrl = imageUrl;
  else delete data.imageUrl;
  const limit = opts.limit ?? 10000;
  const now = Date.now();

  const tokenRows = await prisma.fcmToken.findMany({
    orderBy: { createdAt: "desc" },
    take: limit,
    select: {
      token: true,
      activeOnFeedAt: true,
      user: { select: { id: true, language: true, guest: true, topics: true } },
    },
  });

  // App-open presence (Reader stamps activeOnFeedAt while resumed).
  // 40s sits just above the Reader's 25s heartbeat so force-kill stale stamps expire fast.
  const feedActiveCutoff = Date.now() - 40_000;
  let feedSkipped = 0;
  let topicSkipped = 0;
  const topicGate = opts.requiredTopics?.length
    ? opts.requiredTopics
    : [opts.requiredTopic ?? null];

  // Group by language. Keep ALL eligible users for bell inbox; split FCM tokens
  // into idle (tray) vs active (silent — no tray).
  const byLang = new Map<
    string,
    { idleTokens: string[]; activeTokens: string[]; userIds: string[] }
  >();
  for (const row of tokenRows) {
    if (opts.respectTopics && !userAllowsAnyTopic(row.user?.topics, topicGate)) {
      topicSkipped += 1;
      continue;
    }
    const lang = normalizeLang(row.user?.language);
    if (opts.onlyLang && lang !== opts.onlyLang) continue;
    let bucket = byLang.get(lang);
    if (!bucket) {
      bucket = { idleTokens: [], activeTokens: [], userIds: [] };
      byLang.set(lang, bucket);
    }
    const activeAt = row.activeOnFeedAt?.getTime() ?? 0;
    const appOpen = activeAt >= feedActiveCutoff;
    if (appOpen) feedSkipped += 1;
    if (row.token) {
      if (appOpen) bucket.activeTokens.push(row.token);
      else bucket.idleTokens.push(row.token);
    }
    // Inbox rows for everyone eligible (including guests / app-open silent).
    if (row.user?.id) bucket.userIds.push(row.user.id);
  }
  if (feedSkipped > 0) {
    console.info(`[fcm] appForegroundSkipped=${feedSkipped} story=${opts.storyId}`);
  }
  if (topicSkipped > 0) {
    console.info(
      `[fcm] topicSkipped=${topicSkipped} topic=${opts.requiredTopic || "-"} story=${opts.storyId}`,
    );
  }

  let attempted = 0;
  let success = 0;
  const sentLangs: string[] = [];

  for (const [lang, bucket] of byLang) {
    if (opts.onlyLang && lang !== opts.onlyLang) continue;
    // Exact language match only — never substitute another edition's headline.
    const title =
      opts.forceTitleByLang?.[lang] ?? headlineForLang(opts.editions, lang, breaking);
    if (!title) {
      console.info(
        `[fcm] skip lang=${lang} story=${opts.storyId} — no ${lang} headline (no cross-lang fallback)`,
      );
      continue;
    }

    const notifData: Prisma.InputJsonValue = {
      storyId: opts.storyId,
      ...(imageUrl ? { imageUrl: String(imageUrl) } : {}),
      ...(data.digest ? { digest: data.digest, count: data.count } : {}),
    };

    let uniqueTokens = [...new Set(bucket.idleTokens.filter(Boolean))];
    if (opts.applyThrottle) {
      const filtered = filterThrottledTokens(uniqueTokens, now);
      if (filtered.skipped) {
        console.info(
          `[fcm] throttle skip lang=${lang} tokens=${filtered.skipped} story=${opts.storyId}`
        );
      }
      uniqueTokens = filtered.send;
    }

    // Bell inbox for all eligible users (silent when app open; tray when away).
    const uniqueUsers = [...new Set(bucket.userIds)];
    if (uniqueUsers.length > 0) {
      await prisma.notification.createMany({
        data: uniqueUsers.map((userId) => ({
          userId,
          kind: opts.kind,
          title: title.slice(0, 200),
          body: title.slice(0, 500),
          data: notifData,
        })),
      });
    }

    if (uniqueTokens.length === 0) {
      sentLangs.push(lang);
      continue;
    }

    // Title + body both carry the headline so lock screens always show the news title.
    const fcm = await sendFcmToTokens(uniqueTokens, {
      title,
      body: title,
      imageUrl,
      data: { ...data, title, body: title },
    });
    if (opts.applyThrottle && fcm.success > 0) {
      markTokensPushed(uniqueTokens, now);
    }
    attempted += fcm.attempted;
    success += fcm.success;
    sentLangs.push(lang);
    if (fcm.skipped) {
      console.warn(`[fcm] skipped lang=${lang} (no credentials)`);
    }
  }

  return { languages: sentLangs, attempted, success };
}

export async function notifyUser(
  userId: string,
  kind: NotificationKind,
  title: string,
  body?: string,
  data?: Prisma.InputJsonValue
) {
  const row = await prisma.notification.create({
    data: { userId, kind, title, body, data },
  });
  const tokens = await tokensForUsers([userId]);
  const str = asStringData(data) || {};
  const imageUrl = absolutePushImage(str.imageUrl, str.heroUrl);
  if (imageUrl) str.imageUrl = imageUrl;
  await sendFcmToTokens(tokens, {
    title,
    body,
    imageUrl,
    data: Object.keys(str).length ? str : undefined,
  });
  return row;
}
