import type { AdminArea } from "./tokens";
import { ADMIN_AREAS } from "./tokens";

/** Single label + help map for Roles, access denied, account, and related desk copy. */
export const AREA_INFO: Record<AdminArea, [string, string]> = {
  dashboard: ["Dashboard", "Overview tiles and alerts"],
  posts: ["News articles", "Browse, filter and archive stories"],
  editor: ["Create article", "Drafts, edits, translations"],
  review: ["Review queue", "Approve, publish, schedule, unpublish"],
  breaking: ["Breaking news", "Pin, unpin, breaking tag"],
  push: ["Push notifications", "Compose, target, send"],
  curation: ["Feed curation", "Pin, reorder, edition feeds"],
  audio: ["Audio briefs", "Daily audio summary"],
  local: ["Local essentials", "Data feeds for local information"],
  media: ["Media", "News media library and KYC document folders"],
  factcheck: ["Fact-check & corrections", "Verify claims, publish corrections"],
  forwards: ["Reader forwards", "Viral claims to check"],
  reports: ["Reported stories", "Moderation queue, hide, unpublish"],
  grievance: ["Grievance desk", "Reader complaints under IT Rules"],
  legal: ["Legal holds", "Court orders, notices, holds"],
  reporters: ["Contributors", "Applications, KYC, levels"],
  tasks: ["Open tasks", "Post and close paid tasks"],
  payouts: ["Payouts", "Contributor payments"],
  ads: ["Ads & sponsored", "Formats, frequency, delivery"],
  advertisers: ["Advertisers & invoices", "Orders, billing, credit"],
  analytics: ["Analytics", "Dashboards (no personal data)"],
  users: ["App users", "Block, export, delete"],
  exports: ["Data exports", "CSV and API exports"],
  staff: ["Staff", "Invite, assign, revoke"],
  roles: ["Roles & permissions", "Roles and access matrix"],
  settings: ["Settings & flags", "Platform caps, releases, integrations, audit"],
  automation: ["Automation feeds", "RSS/sitemap ingest, process queue, auto-publish"],
};

export const AREA_LABELS: Record<AdminArea, string> = Object.fromEntries(
  (ADMIN_AREAS as readonly AdminArea[]).map((a) => [a, AREA_INFO[a][0]]),
) as Record<AdminArea, string>;

export function areaLabel(area: string): string {
  return (AREA_LABELS as Record<string, string>)[area] ?? area;
}
