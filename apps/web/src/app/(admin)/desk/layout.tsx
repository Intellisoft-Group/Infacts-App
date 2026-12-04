import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getStaffFromCookie, levelOf } from "@/lib/admin-guard";
import { ACCOUNT_HREF, filterNavForStaff } from "@/lib/admin-nav";
import { getNavBadges } from "@/lib/admin-data";
import { staffLoginHref } from "@/lib/staff-paths";
import Sidebar from "@/components/admin/Sidebar";

export const dynamic = "force-dynamic";

function shortName(name: string | null, email: string | null) {
  const n = (name ?? "").trim();
  if (!n) return email?.split("@")[0] ?? "Staff member";
  const parts = n.split(/\s+/);
  return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.` : parts[0];
}

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getStaffFromCookie();
  if (!ctx) redirect(staffLoginHref());

  const badges = await getNavBadges().catch(() => null);
  const groups = filterNavForStaff((area) => levelOf(ctx, area), badges);

  const initials = (ctx.name ?? ctx.email ?? "S")
    .split(/[\s@.]+/)
    .filter(Boolean)
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <div className="shell">
      <Suspense fallback={<aside className="sidebar" />}>
        <Sidebar
          groups={groups}
          who={{ name: shortName(ctx.name, ctx.email), initials }}
          role={ctx.roleName}
          accountHref={ACCOUNT_HREF}
        />
      </Suspense>
      <div className="main">
        <main className="page">{children}</main>
      </div>
    </div>
  );
}
