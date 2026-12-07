import type { AccessLevel } from "@prisma/client";
import type { IconName } from "@/components/admin/ui";
import { canEdit, canView } from "./auth";
import type { AdminArea } from "./tokens";

export type BadgeKey = "review" | "forwards" | "reports" | "grievance" | "reporters" | "creative";

export type NavMinLevel = "VIEW" | "EDIT" | "FULL";

export type NavItem = {
  href: string;
  label: string;
  area: AdminArea | null;
  icon: IconName;
  /** live count shown as a red pill (only when the viewer can edit) */
  badge?: BadgeKey;
  /** item is only "active" when this query param matches (e.g. Audit log inside Settings) */
  query?: [string, string];
  /** Minimum permission on `area` to see the link (default VIEW). */
  minLevel?: NavMinLevel;
};
export type NavGroup = { title: string; items: NavItem[] };

/** Mirrors design/source/AdminNav.dc.html — Users, Staff, Contributors are separate pages. */
export const ADMIN_NAV: NavGroup[] = [
  {
    title: "OVERVIEW",
    items: [
      { href: "/desk", label: "Dashboard", area: "dashboard", icon: "home" },
      { href: "/desk/analytics", label: "Analytics", area: "analytics", icon: "chart" },
    ],
  },
  {
    title: "NEWSROOM",
    items: [
      { href: "/desk/posts/new", label: "Create article", area: "editor", icon: "pen" },
      { href: "/desk/posts", label: "News articles", area: "posts", icon: "list" },
      { href: "/desk/review", label: "Review queue", area: "review", badge: "review", icon: "inbox" },
      { href: "/desk/breaking", label: "Breaking news", area: "breaking", icon: "bolt" },
      { href: "/desk/push", label: "Push notifications", area: "push", icon: "bell" },
      { href: "/desk/curation", label: "Feed curation", area: "curation", icon: "layers" },
      { href: "/desk/audio", label: "Audio briefs", area: "audio", icon: "headphones" },
      { href: "/desk/local", label: "Local essentials", area: "local", icon: "pin" },
      { href: "/desk/media", label: "News media", area: "media", icon: "image" },
      { href: "/desk/media/kyc", label: "KYC media", area: "media", icon: "badge" },
    ],
  },
  {
    title: "STANDARDS & SAFETY",
    items: [
      { href: "/desk/fact-check", label: "Fact-check & corrections", area: "factcheck", icon: "shield" },
      { href: "/desk/forwards", label: "Reader forwards", area: "forwards", badge: "forwards", icon: "share" },
      { href: "/desk/reports", label: "Reported stories", area: "reports", badge: "reports", icon: "flag" },
      { href: "/desk/grievance", label: "Grievance desk", area: "grievance", badge: "grievance", icon: "message" },
      { href: "/desk/legal", label: "Legal holds", area: "legal", icon: "scale" },
    ],
  },
  {
    title: "PEOPLE",
    items: [
      { href: "/desk/users", label: "App users", area: "users", icon: "users" },
      { href: "/desk/staff", label: "Staff", area: "staff", icon: "badge" },
      { href: "/desk/contributors", label: "Contributors", area: "reporters", badge: "reporters", icon: "mic" },
      { href: "/desk/roles", label: "Roles & permissions", area: "roles", icon: "key" },
    ],
  },
  {
    title: "CONTRIBUTOR OPS",
    items: [
      { href: "/desk/tasks", label: "Open tasks", area: "tasks", icon: "checklist" },
      { href: "/desk/payouts", label: "Payouts", area: "payouts", icon: "wallet" },
    ],
  },
  {
    title: "REVENUE",
    items: [
      { href: "/desk/ads", label: "Ads & sponsored", area: "ads", icon: "megaphone" },
      {
        href: "/desk/ads?view=review",
        label: "Creative review",
        area: "ads",
        badge: "creative",
        query: ["view", "review"],
        icon: "spark",
        minLevel: "EDIT",
      },
      { href: "/desk/advertisers", label: "Advertisers & invoices", area: "advertisers", icon: "building" },
    ],
  },
  {
    title: "DATA & SYSTEM",
    items: [
      { href: "/desk/exports", label: "Data exports", area: "exports", icon: "download" },
      { href: "/desk/categories", label: "Categories", area: "settings", icon: "tag" },
      { href: "/desk/locations", label: "Locations", area: "settings", icon: "map" },
      { href: "/desk/automation", label: "Automation feeds", area: "automation", icon: "plug" },
      { href: "/desk/settings", label: "Platform settings", area: "settings", icon: "settings" },
      { href: "/desk/releases", label: "App releases", area: "settings", icon: "rocket" },
      { href: "/desk/integrations", label: "Integrations & API", area: "settings", icon: "plug" },
      { href: "/desk/settings?tab=audit", label: "Audit log", area: "settings", query: ["tab", "audit"], icon: "scroll" },
    ],
  },
];

export const ACCOUNT_HREF = "/desk/account";

function meetsMin(level: AccessLevel, min: NavMinLevel = "VIEW") {
  if (min === "VIEW") return canView(level);
  if (min === "EDIT") return canEdit(level);
  return level === "FULL";
}

/** Shared desk sidebar filter (layout + role menu preview). */
export function filterNavForStaff(
  levelFor: (area: AdminArea) => AccessLevel,
  badges?: Partial<Record<BadgeKey, number>> | null,
): { title: string; items: { href: string; label: string; icon: IconName; viewOnly: boolean; badge?: number; query?: [string, string] }[] }[] {
  return ADMIN_NAV.map((g) => ({
    title: g.title,
    items: g.items
      .filter((i) => {
        if (i.area === null) return true;
        return meetsMin(levelFor(i.area), i.minLevel ?? "VIEW");
      })
      .map((i) => {
        const level = i.area ? levelFor(i.area) : ("FULL" as AccessLevel);
        const editable = canEdit(level);
        return {
          href: i.href,
          label: i.label,
          icon: i.icon,
          viewOnly: !editable,
          badge: i.badge && editable && badges ? badges[i.badge] : undefined,
          query: i.query,
        };
      }),
  })).filter((g) => g.items.length > 0);
}
