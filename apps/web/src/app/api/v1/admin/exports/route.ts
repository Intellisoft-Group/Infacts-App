import { prisma } from "@/lib/prisma";
import { ApiError, wrap } from "@/lib/http";
import { audit, levelOf, requireStaff } from "@/lib/admin-guard";
import { bestEdition } from "@/lib/serializers";

export const dynamic = "force-dynamic";

function esc(v: unknown) {
  if (v === null || v === undefined) return "";
  const s = v instanceof Date ? v.toISOString() : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function csv(headers: string[], rows: unknown[][]) {
  return [headers.join(","), ...rows.map((r) => r.map(esc).join(","))].join("\r\n");
}

const EXPORT_TYPES = ["stories", "users", "earnings", "reports", "grievances", "campaigns", "payouts", "claims"] as const;

const PII_EXPORT_TYPES = new Set(["users", "earnings", "grievances", "payouts"]);

export const GET = wrap(async (req) => {
  const ctx = await requireStaff(req, "exports", "view");
  const type = new URL(req.url).searchParams.get("type") ?? "";
  // Mass PII / money exports require FULL (VIEW/EDIT cannot bulk-download phones).
  if (PII_EXPORT_TYPES.has(type) && levelOf(ctx, "exports") !== "FULL") {
    throw new ApiError("FULL access on exports is required for this download", 403);
  }
  let body = "";
  switch (type) {
    case "stories": {
      const rows = await prisma.story.findMany({
        orderBy: { createdAt: "desc" },
        take: 20000,
        include: { editions: true, category: true, location: true, author: true },
      });
      body = csv(
        ["id", "status", "kind", "reach", "headline", "category", "location", "author", "views", "likes", "dislikes", "comments", "saves", "shares", "publishedAt", "createdAt"],
        rows.map((s) => [
          s.id,
          s.status,
          s.kind,
          s.reach,
          bestEdition(s)?.headline,
          s.category?.nameEn,
          s.location?.name,
          s.author?.name,
          s.viewCount,
          s.likeCount,
          s.dislikeCount,
          s.commentCount,
          s.saveCount,
          s.shareCount,
          s.publishedAt,
          s.createdAt,
        ])
      );
      break;
    }
    case "users": {
      const rows = await prisma.user.findMany({ orderBy: { createdAt: "desc" }, take: 50000, include: { location: true } });
      body = csv(
        ["id", "name", "phone", "lastLoginPhone", "lastLoginAt", "email", "kind", "guest", "language", "location", "createdAt"],
        rows.map((u) => [
          u.id,
          u.name,
          u.phone,
          u.lastLoginPhone,
          u.lastLoginAt,
          u.email,
          u.kind,
          u.guest,
          u.language,
          u.location?.name,
          u.createdAt,
        ])
      );
      break;
    }
    case "earnings": {
      const rows = await prisma.earning.findMany({ orderBy: { createdAt: "desc" }, take: 50000, include: { user: true } });
      body = csv(
        ["id", "reporter", "contributorId", "storyId", "views", "amountInr", "periodStart", "periodEnd", "batchId"],
        rows.map((e) => [e.id, e.user.name, e.user.contributorId, e.storyId, e.viewCount, e.amountInr, e.periodStart, e.periodEnd, e.payoutBatchId])
      );
      break;
    }
    case "reports": {
      const rows = await prisma.storyReport.findMany({ orderBy: { createdAt: "desc" }, take: 20000 });
      body = csv(["id", "storyId", "reason", "details", "status", "createdAt"], rows.map((r) => [r.id, r.storyId, r.reason, r.details, r.status, r.createdAt]));
      break;
    }
    case "grievances": {
      const rows = await prisma.grievance.findMany({ orderBy: { createdAt: "desc" }, take: 20000 });
      body = csv(["id", "subject", "body", "name", "email", "phone", "status", "createdAt"], rows.map((r) => [r.id, r.subject, r.body, r.name, r.email, r.phone, r.status, r.createdAt]));
      break;
    }
    case "campaigns": {
      const rows = await prisma.campaign.findMany({ orderBy: { createdAt: "desc" }, include: { advertiser: true } });
      body = csv(
        ["id", "advertiser", "name", "format", "status", "served", "impressions", "clicks", "completedViews", "leadsCount", "budgetInr", "startAt", "endAt"],
        rows.map((c) => [c.id, c.advertiser.name, c.name, c.format, c.status, c.served, c.impressions, c.clicks, c.completedViews, c.leadsCount, c.budgetInr, c.startAt, c.endAt])
      );
      break;
    }
    case "payouts": {
      const rows = await prisma.payoutBatch.findMany({ orderBy: { createdAt: "desc" } });
      body = csv(["id", "status", "totalInr", "weekOf", "paidAt", "notes"], rows.map((p) => [p.id, p.status, p.totalInr, p.weekOf, p.paidAt, p.notes]));
      break;
    }
    case "claims": {
      const rows = await prisma.factCheckClaim.findMany({ orderBy: { createdAt: "desc" }, take: 20000 });
      body = csv(["id", "claimText", "claimUrl", "verdict", "verdictNote", "createdAt"], rows.map((r) => [r.id, r.claimText, r.claimUrl, r.verdict, r.verdictNote, r.createdAt]));
      break;
    }
    default:
      throw new ApiError(`type must be one of ${EXPORT_TYPES.join(", ")}`, 422);
  }
  await audit(ctx, `export:${type}`, "exports");
  return new Response("\uFEFF" + body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="infacts-${type}-${new Date().toISOString().slice(0, 10)}.csv"`,
    },
  });
});
