"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import ResourceManager from "./ResourceManager";
import { CAMPAIGN_FIELDS, FORMAT_LABEL } from "./CampaignForm";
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
function result(r: any) {
  if (!r.impressions) return "—";
  const ctr = ((r.clicks ?? 0) / r.impressions) * 100;
  return `CTR ${ctr.toFixed(1)}%`;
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
      aside={reviewOnly ? "Approve to schedule · then go live from Ads" : "Higher priority fills first"}
      canEdit={canEdit}
      hideCreate
      initialFilters={reviewOnly ? { status: "IN_REVIEW" } : undefined}
      emptyText={reviewOnly ? "No creatives waiting for review" : "No campaigns yet"}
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
          render: (r) =>
            r.targetDistrict ||
            (r.targetReach ? String(r.targetReach).charAt(0) + String(r.targetReach).slice(1).toLowerCase() : "Everywhere"),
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
              <span>{r.impressions ? `${fmtCompact(r.impressions)} views` : "—"}</span>
              <span className="progress" title="Share of the flight elapsed">
                <i style={{ width: `${flightPct(r)}%` }} />
              </span>
            </span>
          ),
        },
        { key: "clicks", label: "Result", render: (r) => result(r) },
        { key: "status", label: "Status", render: (r) => <Badge>{r.status}</Badge> },
      ]}
      fields={CAMPAIGN_FIELDS}
      rowActions={
        reviewOnly
          ? [
              {
                label: "Approve",
                tone: "primary",
                body: { status: "SCHEDULED" },
                when: { key: "status", in: ["IN_REVIEW"] },
              },
            ]
          : [
              {
                label: "Approve",
                tone: "primary",
                body: { status: "SCHEDULED" },
                when: { key: "status", in: ["IN_REVIEW"] },
              },
              {
                label: "Go live",
                tone: "success",
                body: { status: "LIVE" },
                when: { key: "status", in: ["DRAFT", "SCHEDULED", "PAUSED"] },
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
