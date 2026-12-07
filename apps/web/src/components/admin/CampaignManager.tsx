"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import ResourceManager from "./ResourceManager";
import { CAMPAIGN_FIELDS, FORMAT_LABEL } from "./CampaignForm";
import { creativeLiveBlockReason } from "@/lib/ad-creative";
import { Badge, fmtCompact } from "./ui";

const STATUSES = ["DRAFT", "IN_REVIEW", "SCHEDULED", "LIVE", "PAUSED", "ENDED"].map((v) => ({
  value: v,
  label: v.replace("_", " ").toLowerCase().replace(/^./, (c) => c.toUpperCase()),
}));
const TINTS = ["#EFE6D8", "#FCEFC7", "#D7E3F4", "#F3D3CC", "#E4F3F1", "#E5EEFB"];

const dm = (v: any) => (v ? new Date(v).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : "");
function dates(r: any) {
  if (!r.startAt && !r.endAt) return "—";
  return `${dm(r.startAt) || "…"} – ${dm(r.endAt) || "…"}`;
}
function flightPct(r: any) {
  if (!r.startAt || !r.endAt) return 0;
  const s = new Date(r.startAt).getTime();
  const e = new Date(r.endAt).getTime();
  if (e <= s) return 0;
  return Math.max(0, Math.min(100, Math.round(((Date.now() - s) / (e - s)) * 100)));
}
function liveBlock(r: any): string | null {
  return creativeLiveBlockReason(String(r.format || ""), r.creative, {
    headline: r.headline,
    imageUrl: r.imageUrl,
    ctaUrl: r.ctaUrl,
  });
}
function result(r: any) {
  const parts: string[] = [];
  if (r.impressions) {
    const ctr = ((r.clicks ?? 0) / r.impressions) * 100;
    parts.push(`CTR ${ctr.toFixed(1)}%`);
  }
  if (r.format === "VIDEO" && r.completedViews) parts.push(`${fmtCompact(r.completedViews)} completed`);
  if (r.format === "LEAD_FORM" && r.leadsCount) parts.push(`${fmtCompact(r.leadsCount)} leads`);
  return parts.length ? parts.join(" · ") : "—";
}

export default function CampaignManager({
  canEdit,
  reviewOnly = false,
}: {
  canEdit: boolean;
  /** Locked queue of creatives waiting for approve (Creative review nav). */
  reviewOnly?: boolean;
}) {
  return (
    <ResourceManager
      resource="campaigns"
      title={reviewOnly ? "Pending creatives" : "Campaigns"}
      aside={
        reviewOnly
          ? "Approve → Scheduled · Go live from Ads (or auto-live when start time hits)"
          : "Views = reader focus · Served = feed insert · Approve schedules · Go live puts it in the feed"
      }
      canEdit={canEdit}
      hideCreate
      initialFilters={reviewOnly ? { status: "IN_REVIEW" } : undefined}
      emptyText={reviewOnly ? "No creatives waiting for review" : "No campaigns yet"}
      fields={CAMPAIGN_FIELDS}
      editHref={(r) => (r?.id ? `/desk/ads/${r.id}` : null)}
      columns={[
        {
          key: "name",
          label: "Campaign",
          render: (r) => (
            <span className="cell-thumb">
              <span
                className="thumb"
                style={
                  r.imageUrl
                    ? { backgroundImage: `url(${r.imageUrl})` }
                    : { backgroundColor: TINTS[(r.name?.length ?? 0) % TINTS.length] }
                }
              />
              <span style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
                <span className="cell-title">{r.name}</span>
                <span className="cell-sub">{r.advertiser?.name ?? "—"}</span>
              </span>
            </span>
          ),
        },
        {
          key: "format",
          label: "Format",
          render: (r) => <span className="badge chip-cat">{FORMAT_LABEL[r.format] ?? r.format}</span>,
        },
        {
          key: "targetDistrict",
          label: "Target",
          render: (r) => {
            const td = String(r.targetDistrict || "").trim();
            if (td.startsWith("loc:")) return `Place · ${td.slice(4, 12)}…`;
            if (td) return td;
            return r.targetReach
              ? String(r.targetReach).charAt(0) + String(r.targetReach).slice(1).toLowerCase()
              : "Everywhere";
          },
        },
        {
          key: "startAt",
          label: "Dates",
          render: (r) => (
            <span className="muted" style={{ whiteSpace: "nowrap" }}>
              {dates(r)}
            </span>
          ),
        },
        {
          key: "impressions",
          label: "Delivered",
          render: (r) => (
            <span style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <span>
                {r.impressions ? `${fmtCompact(r.impressions)} views` : "—"}
                {r.served ? (
                  <span className="muted" style={{ marginLeft: 6, fontSize: 12 }}>
                    · {fmtCompact(r.served)} served
                  </span>
                ) : null}
              </span>
              <span className="progress" title="Share of the flight elapsed">
                <i style={{ width: `${flightPct(r)}%` }} />
              </span>
            </span>
          ),
        },
        { key: "clicks", label: "Result", render: (r) => result(r) },
        {
          key: "status",
          label: "Status",
          render: (r) => (
            <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
              <Badge>{r.status}</Badge>
              {liveBlock(r) && (r.status === "SCHEDULED" || r.status === "DRAFT" || r.status === "PAUSED") ? (
                <span className="muted" style={{ fontSize: 11, maxWidth: 140 }} title={liveBlock(r) ?? undefined}>
                  LIVE blocked
                </span>
              ) : null}
            </span>
          ),
        },
      ]}
      rowActions={
        reviewOnly
          ? [
              {
                label: "Approve",
                tone: "primary",
                body: { status: "SCHEDULED" },
                when: { key: "status", in: ["IN_REVIEW"] },
                guard: (r) => {
                  const reason = liveBlock(r);
                  return reason ? `Cannot approve: ${reason}` : null;
                },
              },
            ]
          : [
              {
                label: "Approve",
                tone: "primary",
                body: { status: "SCHEDULED" },
                when: { key: "status", in: ["IN_REVIEW"] },
                guard: (r) => {
                  const reason = liveBlock(r);
                  return reason ? `Cannot approve: ${reason}` : null;
                },
              },
              {
                label: "Go live",
                tone: "success",
                body: { status: "LIVE" },
                when: { key: "status", in: ["DRAFT", "SCHEDULED", "PAUSED"] },
                guard: (r) => {
                  const reason = liveBlock(r);
                  return reason ? `Cannot go LIVE: ${reason}` : null;
                },
              },
              { label: "Pause", body: { status: "PAUSED" }, when: { key: "status", in: ["LIVE"] } },
              {
                label: "End",
                tone: "danger",
                body: { status: "ENDED" },
                confirm: "End this campaign?",
                when: { key: "status", in: ["LIVE", "PAUSED"] },
              },
            ]
      }
      filters={reviewOnly ? [] : [{ key: "status", label: "Status", options: STATUSES }]}
    />
  );
}
