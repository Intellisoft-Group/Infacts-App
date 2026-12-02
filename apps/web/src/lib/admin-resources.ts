/* eslint-disable @typescript-eslint/no-explicit-any */
import { prisma } from "./prisma";
import { ApiError, type Body } from "./http";
import { publicMediaUrl } from "./media-url";
import { broadcast } from "./notify";
import type { StaffContext } from "./admin-guard";
import type { AdminArea } from "./tokens";

type FieldT = "string" | "int" | "float" | "bool" | "date" | "json" | "enum" | "strings";
export type FieldDef = { t: FieldT; req?: boolean; values?: readonly string[]; max?: number; nullable?: boolean; nn?: boolean };

export type ResDef = {
  model: string;
  area: AdminArea;
  fields: Record<string, FieldDef>;
  orderBy: any;
  search?: string[];
  filters?: string[];
  include?: any;
  where?: any;
  create?: boolean;
  remove?: boolean;
  onAction?: (action: string, row: any, body: Body, ctx: StaffContext) => Promise<void>;
};

const E = {
  level: ["STATE", "DISTRICT", "MANDAL", "LOCALITY", "PINCODE"],
  taskStatus: ["OPEN", "CLAIMED", "SUBMITTED", "CLOSED"],
  campaignStatus: ["DRAFT", "IN_REVIEW", "SCHEDULED", "LIVE", "PAUSED", "ENDED"],
  adFormat: ["SPONSORED_CARD", "VIDEO", "CAROUSEL", "LOCAL_BUSINESS", "LEAD_FORM"],
  reach: ["LOCAL", "DISTRICT", "STATE", "NATIONAL"],
  verdict: ["TRUE", "FALSE", "MISLEADING", "CHECKING", "UNVERIFIED"],
} as const;

const claimFields: Record<string, FieldDef> = {
  claimText: { t: "string", max: 2000 },
  claimUrl: { t: "string", max: 500 },
  imageUrl: { t: "string", max: 500 },
  verdict: { t: "enum", values: E.verdict },
  verdictNote: { t: "string", max: 2000 },
};

export const RESOURCES: Record<string, ResDef> = {
  categories: {
    model: "category",
    area: "settings",
    orderBy: { sortOrder: "asc" },
    search: ["slug", "nameEn"],
    create: true,
    remove: true,
    fields: {
      slug: { t: "string", req: true, max: 40 },
      nameEn: { t: "string", req: true, max: 60 },
      nameTe: { t: "string", max: 60 },
      nameHi: { t: "string", max: 60 },
      nameTa: { t: "string", max: 60 },
      nameKn: { t: "string", max: 60 },
      icon: { t: "string", max: 30 },
      sortOrder: { t: "int" },
      active: { t: "bool" },
    },
  },
  locations: {
    model: "location",
    area: "settings",
    orderBy: [{ level: "asc" }, { name: "asc" }],
    search: ["name"],
    filters: ["level", "parentId"],
    include: {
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
    create: true,
    remove: true,
    fields: {
      name: { t: "string", req: true, max: 80 },
      nameTe: { t: "string", max: 80 },
      nameHi: { t: "string", max: 80 },
      nameTa: { t: "string", max: 80 },
      nameKn: { t: "string", max: 80 },
      level: { t: "enum", values: E.level, req: true },
      parentId: { t: "string" },
    },
  },
  audio: {
    model: "audioBrief",
    area: "audio",
    orderBy: { publishedAt: "desc" },
    search: ["title"],
    filters: ["language"],
    create: true,
    remove: true,
    fields: {
      language: { t: "string", req: true, max: 5 },
      title: { t: "string", req: true, max: 160 },
      audioUrl: { t: "string", req: true, max: 500 },
      durationSec: { t: "int" },
      publishedAt: { t: "date" },
      chapters: { t: "json" },
      active: { t: "bool" },
    },
  },
  local: {
    model: "localEssential",
    area: "local",
    orderBy: { updatedAt: "desc" },
    search: ["title", "kind", "value"],
    filters: ["locationId", "kind"],
    include: { location: { select: { id: true, name: true, level: true } } },
    create: true,
    remove: true,
    fields: {
      locationId: { t: "string", req: true },
      kind: { t: "string", req: true, max: 40 },
      title: { t: "string", req: true, max: 80 },
      value: { t: "string", req: true, max: 80 },
      unit: { t: "string", max: 20 },
    },
  },
  sourcepublishers: {
    model: "sourcePublisher",
    area: "automation",
    orderBy: { name: "asc" },
    search: ["name", "siteUrl"],
    filters: ["active"],
    include: {
      _count: { select: { feeds: true } },
    },
    create: true,
    remove: true,
    fields: {
      name: { t: "string", req: true, max: 120 },
      siteUrl: { t: "string", max: 500 },
      logoUrl: { t: "string", max: 500 },
      active: { t: "bool" },
    },
  },
  sourcefeeds: {
    model: "sourceFeed",
    area: "automation",
    orderBy: { updatedAt: "desc" },
    search: ["name", "feedUrl", "siteUrl", "language"],
    filters: ["active", "trusted", "autoPublish", "reach", "categoryId", "locationId", "publisherId", "language"],
    include: {
      publisher: { select: { id: true, name: true } },
      category: { select: { id: true, nameEn: true } },
      location: { select: { id: true, name: true, level: true } },
      _count: { select: { ingestItems: true, stories: true } },
    },
    create: true,
    remove: true,
    fields: {
      name: { t: "string", req: true, max: 120 },
      feedUrl: { t: "string", req: true, max: 500 },
      siteUrl: { t: "string", max: 500 },
      language: { t: "string", req: true, max: 8 },
      publisherId: { t: "string" },
      categoryId: { t: "string" },
      locationId: { t: "string" },
      reach: { t: "enum", values: E.reach, req: true },
      active: { t: "bool" },
      trusted: { t: "bool" },
      autoPublish: { t: "bool" },
      pollMinutes: { t: "int" },
      searchImageFallback: { t: "bool" },
      lastError: { t: "string", max: 1000 },
    },
  },
  media: {
    model: "mediaAsset",
    area: "media",
    orderBy: { createdAt: "desc" },
    search: ["url", "alt"],
    include: {},
    create: true,
    remove: true,
    fields: {
      url: { t: "string", req: true, max: 500 },
      mimeType: { t: "string", req: true, max: 60 },
      alt: { t: "string", max: 200, nullable: true },
      storyId: { t: "string" },
    },
  },
  tasks: {
    model: "task",
    area: "tasks",
    orderBy: { createdAt: "desc" },
    search: ["title", "description"],
    filters: ["status", "locationId"],
    include: {
      location: { select: { id: true, name: true } },
      claimedBy: { select: { id: true, name: true, phone: true } },
    },
    create: true,
    remove: true,
    fields: {
      title: { t: "string", req: true, max: 160 },
      description: { t: "string", max: 2000 },
      locationId: { t: "string" },
      payHintInr: { t: "int", nullable: true },
      status: { t: "enum", values: E.taskStatus },
      dueAt: { t: "date", nullable: true },
    },
  },
  advertisers: {
    model: "advertiser",
    area: "advertisers",
    orderBy: { createdAt: "desc" },
    search: ["name", "email", "phone"],
    include: { _count: { select: { campaigns: true } } },
    create: true,
    remove: true,
    fields: {
      name: { t: "string", req: true, max: 120 },
      email: { t: "string", max: 120 },
      phone: { t: "string", max: 20 },
    },
  },
  invoices: {
    model: "invoice",
    area: "advertisers",
    orderBy: { createdAt: "desc" },
    filters: ["advertiserId", "status"],
    include: { advertiser: { select: { id: true, name: true } } },
    create: true,
    remove: true,
    fields: {
      advertiserId: { t: "string", req: true },
      amountInr: { t: "float", req: true },
      status: { t: "enum", values: ["unpaid", "paid", "overdue", "void"] },
      dueAt: { t: "date", nullable: true },
      paidAt: { t: "date", nullable: true },
      notes: { t: "string", max: 500 },
    },
  },
  campaigns: {
    model: "campaign",
    area: "ads",
    orderBy: { createdAt: "desc" },
    search: ["name", "headline"],
    filters: ["status", "advertiserId", "format"],
    include: { advertiser: { select: { id: true, name: true } } },
    create: true,
    remove: true,
    fields: {
      advertiserId: { t: "string", req: true },
      name: { t: "string", req: true, max: 120 },
      format: { t: "enum", values: E.adFormat },
      status: { t: "enum", values: E.campaignStatus },
      headline: { t: "string", max: 120 },
      body: { t: "string", max: 400 },
      imageUrl: { t: "string", max: 500 },
      ctaUrl: { t: "string", max: 500 },
      ctaLabel: { t: "string", max: 40 },
      targetReach: { t: "enum", values: E.reach, nullable: true },
      targetDistrict: { t: "string", max: 80 },
      startAt: { t: "date", nullable: true },
      endAt: { t: "date", nullable: true },
      budgetInr: { t: "float", nullable: true },
    },
  },
  releases: {
    model: "appRelease",
    area: "settings",
    orderBy: { publishedAt: "desc" },
    filters: ["platform"],
    create: true,
    remove: true,
    fields: {
      platform: { t: "enum", values: ["android", "ios", "web"], req: true },
      version: { t: "string", req: true, max: 20 },
      buildNumber: { t: "int", req: true },
      forceUpdate: { t: "bool" },
      notes: { t: "string", max: 1000 },
      storeUrl: { t: "string", max: 500 },
    },
  },
  push: {
    model: "pushCampaign",
    area: "push",
    orderBy: { createdAt: "desc" },
    search: ["title", "body"],
    filters: ["status"],
    create: true,
    remove: true,
    fields: {
      title: { t: "string", req: true, max: 120 },
      body: { t: "string", req: true, max: 240 },
      storyId: { t: "string" },
      audience: { t: "string", max: 60, nn: true },
      scheduledAt: { t: "date", nullable: true },
    },
    onAction: async (action, row) => {
      if (action !== "send") throw new ApiError("Unknown action", 422);
      if (row.status === "sent") throw new ApiError("Already sent", 409);
      let imageUrl: string | null = null;
      if (row.storyId) {
        const story = await prisma.story.findUnique({
          where: { id: row.storyId },
          select: { heroUrl: true },
        });
        imageUrl = publicMediaUrl(story?.heroUrl) || null;
      }
      const n = await broadcast({
        kind: row.storyId ? "STORY" : "SYSTEM",
        title: row.title,
        body: row.body,
        imageUrl,
        data: row.storyId
          ? { storyId: row.storyId, ...(imageUrl ? { imageUrl } : {}) }
          : undefined,
      });
      if (n.skipped) {
        throw new ApiError(
          "FCM not configured — put secrets/firebase-adminsdk.json on the server",
          503,
        );
      }
      if (n.success < 1) {
        throw new ApiError(
          `Push failed (attempted=${n.attempted}, success=0). Check FcmToken rows and Firebase project_id.`,
          502,
          { attempted: n.attempted, success: n.success },
        );
      }
      await prisma.pushCampaign.update({
        where: { id: row.id },
        data: { status: "sent", sentAt: new Date() },
      });
    },
  },
  reports: {
    model: "storyReport",
    area: "reports",
    orderBy: { createdAt: "desc" },
    search: ["reason", "details"],
    filters: ["status", "storyId"],
    include: {
      story: { include: { editions: { take: 1 } } },
      user: { select: { id: true, name: true, phone: true } },
    },
    remove: true,
    fields: { status: { t: "enum", values: ["open", "reviewing", "dismissed", "actioned"] } },
    onAction: async (action, row) => {
      if (action === "takedown") {
        const story = await prisma.story.findUnique({ where: { id: row.storyId } });
        if (story?.legalHold) throw new ApiError("Story is under legal hold", 409);
        await prisma.story.update({ where: { id: row.storyId }, data: { status: "ARCHIVED" } });
        await prisma.storyReport.updateMany({ where: { storyId: row.storyId, status: "open" }, data: { status: "actioned" } });
      } else if (action === "dismiss") {
        await prisma.storyReport.update({ where: { id: row.id }, data: { status: "dismissed" } });
      } else throw new ApiError("Unknown action", 422);
    },
  },
  grievances: {
    model: "grievance",
    area: "grievance",
    orderBy: { createdAt: "desc" },
    search: ["subject", "body", "name", "email", "phone"],
    filters: ["status"],
    remove: false,
    fields: { status: { t: "enum", values: ["open", "in_progress", "resolved", "closed"] } },
  },
  tips: {
    model: "readerTip",
    area: "reports",
    orderBy: { createdAt: "desc" },
    search: ["headline", "body", "categoryHint", "locationHint"],
    filters: ["status"],
    include: { user: { select: { id: true, name: true, phone: true } } },
    remove: false,
    fields: { status: { t: "enum", values: ["OPEN", "TRIAGED", "CLOSED"] } },
  },
  factchecks: {
    model: "factCheckClaim",
    area: "factcheck",
    orderBy: { createdAt: "desc" },
    search: ["claimText", "claimUrl", "verdictNote"],
    filters: ["verdict"],
    include: { user: { select: { id: true, name: true, phone: true } } },
    create: true,
    remove: true,
    fields: claimFields,
  },
  forwards: {
    model: "factCheckClaim",
    area: "forwards",
    orderBy: { createdAt: "desc" },
    search: ["claimText", "claimUrl", "verdictNote"],
    filters: ["verdict"],
    where: {
      OR: [{ claimText: { not: null } }, { claimUrl: { not: null } }, { imageUrl: { not: null } }],
    },
    include: { user: { select: { id: true, name: true, phone: true } } },
    create: true,
    remove: true,
    fields: claimFields,
  },
};

const SKIP = Symbol("skip");

function coerce(def: FieldDef, key: string, v: unknown): unknown {
  const empty = v === null || v === undefined || v === "";
  if (empty) {
    if (def.req) throw new ApiError(`${key} is required`, 422);
    if (def.t === "bool") return false;
    if (def.t === "strings") return [];
    if (def.t === "string") return def.nn ? SKIP : null;
    if (def.t === "json") return SKIP;
    return def.nullable ? null : SKIP;
  }
  switch (def.t) {
    case "string":
      return String(v).trim().slice(0, def.max ?? 500);
    case "int": {
      const n = Math.trunc(Number(v));
      if (!Number.isFinite(n)) throw new ApiError(`${key} must be a number`, 422);
      return n;
    }
    case "float": {
      const n = Number(v);
      if (!Number.isFinite(n)) throw new ApiError(`${key} must be a number`, 422);
      return n;
    }
    case "bool":
      return v === true || v === "true" || v === 1 || v === "1" || v === "on";
    case "date": {
      const d = new Date(String(v));
      if (Number.isNaN(d.getTime())) throw new ApiError(`${key} must be a valid date`, 422);
      return d;
    }
    case "json":
      if (typeof v === "string") {
        try {
          return JSON.parse(v);
        } catch {
          throw new ApiError(`${key} must be valid JSON`, 422);
        }
      }
      return v;
    case "enum":
      if (!def.values?.includes(String(v))) throw new ApiError(`${key} must be one of ${def.values?.join(", ")}`, 422);
      return String(v);
    case "strings":
      return Array.isArray(v) ? v.map(String) : String(v).split(",").map((s) => s.trim()).filter(Boolean);
  }
}

export function buildData(res: ResDef, body: Body, mode: "create" | "update") {
  const data: Record<string, unknown> = {};
  for (const [key, def] of Object.entries(res.fields)) {
    if (mode === "update" && !(key in body)) continue;
    if (mode === "create" && !(key in body) && !def.req) continue;
    const val = coerce(def, key, body[key]);
    if (val === SKIP) continue;
    data[key] = val;
  }
  return data;
}

/** Enforce State → District → Mandal → Town/Village parent rules for location writes. */
export async function assertLocationHierarchy(
  data: { level?: unknown; parentId?: unknown },
  existing?: { level: string; parentId: string | null }
) {
  const level = String(data.level ?? existing?.level ?? "");
  const parentId =
    data.parentId !== undefined
      ? data.parentId
        ? String(data.parentId)
        : null
      : (existing?.parentId ?? null);

  if (!level || !E.level.includes(level as (typeof E.level)[number])) {
    throw new ApiError("level must be STATE, DISTRICT, MANDAL, LOCALITY or PINCODE", 422);
  }

  if (level === "STATE") {
    if (parentId) throw new ApiError("States cannot have a parent", 422);
    return;
  }

  const needLabel =
    level === "DISTRICT"
      ? "Districts"
      : level === "MANDAL"
        ? "Mandals"
        : level === "LOCALITY"
          ? "Towns/villages"
          : level === "PINCODE"
            ? "PIN codes"
            : "Places";
  if (!parentId) throw new ApiError(`${needLabel} require a parent`, 422);

  const parent = await prisma.location.findUnique({ where: { id: parentId }, select: { id: true, level: true, name: true } });
  if (!parent) throw new ApiError("Parent location not found", 422);

  if (level === "DISTRICT" && parent.level !== "STATE") {
    throw new ApiError("Districts must sit under a state", 422);
  }
  if (level === "MANDAL" && parent.level !== "DISTRICT") {
    throw new ApiError("Mandals must sit under a district", 422);
  }
  if (level === "LOCALITY" && parent.level !== "MANDAL") {
    throw new ApiError("Towns/villages must sit under a mandal", 422);
  }
  if (level === "PINCODE" && parent.level !== "LOCALITY") {
    throw new ApiError("PIN codes must sit under a town/village (search-only, not a news place)", 422);
  }
}

export function delegate(res: ResDef): any {
  return (prisma as any)[res.model];
}
