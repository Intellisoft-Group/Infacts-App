import type { AccessLevel } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requirePage } from "@/lib/admin-guard";
import { filterNavForStaff } from "@/lib/admin-nav";
import { getNavBadges } from "@/lib/admin-data";
import type { AdminArea } from "@/lib/tokens";
import { BrandLockup } from "@/components/Logo";
import { PageHeader } from "@/components/admin/ui";

export const metadata = { title: "What each role sees" };
export const dynamic = "force-dynamic";

/** design/source/AccessViews.dc.html — seven roles, each with the menu its permissions allow */
const SHOWN: { name: string; note: string; active: string }[] = [
  { name: "Super Admin", note: "Everything, including roles and API keys.", active: "Dashboard" },
  { name: "Editor-in-Chief", note: "All editorial tools. Money and system as allowed.", active: "Review queue" },
  { name: "Desk Editor", note: "Stories and contributors in own districts.", active: "Review queue" },
  { name: "Community Manager", note: "Reported stories, grievances and masked user lookup.", active: "Reported stories" },
  { name: "Ads Manager", note: "Campaigns and advertisers.", active: "Ads & sponsored" },
  { name: "Finance", note: "Payouts and invoices. Analytics: view.", active: "Payouts" },
  { name: "HR Admin", note: "Staff, roles and settings access.", active: "Staff" },
];

export default async function AccessViewsPage({ searchParams }: { searchParams: Promise<{ role?: string }> }) {
  await requirePage("roles");
  const sp = await searchParams;
  const shown = [...SHOWN];
  if (sp.role && !shown.some((s) => s.name === sp.role)) shown.unshift({ name: sp.role, note: "Selected role.", active: "Dashboard" });
  const [roles, badges] = await Promise.all([
    prisma.role.findMany({ where: { name: { in: shown.map((s) => s.name) } }, include: { permissions: true } }),
    getNavBadges().catch(() => null),
  ]);

  return (
    <>
      <PageHeader title="Role menu preview" />
      <div style={{ overflowX: "auto", paddingBottom: 8 }}>
        <div style={{ display: "flex", gap: 20, alignItems: "flex-start", width: "max-content" }}>
          {shown.map((s) => {
            const role = roles.find((r) => r.name === s.name);
            const groups = role
              ? filterNavForStaff(
                  (area: AdminArea) =>
                    (role.permissions.find((p) => p.area === area)?.level ?? "NONE") as AccessLevel,
                  badges,
                )
              : [];
            return (
              <div key={s.name} style={{ width: 220, display: "flex", flexDirection: "column", gap: 10 }}>
                <span className="display" style={{ fontSize: 17, fontWeight: 700, letterSpacing: 0 }}>
                  {s.name}
                </span>
                <span style={{ fontSize: 12.5, lineHeight: 1.4, color: "#3B3F4A", minHeight: 36 }}>{s.note}</span>
                {!role ? (
                  <div className="card card-pad muted small">Role not found in this workspace.</div>
                ) : (
                  <div style={{ width: 220, borderRadius: 14, overflow: "hidden", boxShadow: "0 10px 28px rgba(20,22,28,0.18)", display: "flex" }}>
                    <div className="sidebar" style={{ width: 220, height: "auto", position: "static", minHeight: 900, flex: 1, padding: "18px 10px" }}>
                      <div className="brand">
                        <BrandLockup size={34} tone="light" subtitle="Newsroom console" />
                      </div>
                      {groups.map((g) => (
                        <div key={g.title} style={{ display: "contents" }}>
                          <span className="nav-title">{g.title}</span>
                          {g.items.map((it) => {
                            const on = it.label === s.active;
                            return (
                              <span key={it.href} className={`nav-link${on ? " active" : ""}`}>
                                <span>{it.label}</span>
                                <span className="nav-end">
                                  {it.viewOnly && <span className="nav-view">VIEW</span>}
                                  {!it.viewOnly && it.badge ? <span className="nav-count">{it.badge}</span> : null}
                                </span>
                              </span>
                            );
                          })}
                        </div>
                      ))}
                      <div className="nav-account" style={{ position: "static" }}>
                        <span className="nav-avatar">{s.name.slice(0, 2).toUpperCase()}</span>
                        <span className="nav-who">
                          <b>{s.name.split(" ")[0]}</b>
                          <span>{s.name}</span>
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}
