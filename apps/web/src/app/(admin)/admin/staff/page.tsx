import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requirePage } from "@/lib/admin-guard";
import { PageHeader } from "@/components/admin/ui";
import StaffManager from "@/components/admin/StaffManager";

export const metadata = { title: "Staff" };
export const dynamic = "force-dynamic";

export default async function StaffPage() {
  const { ctx, canEdit } = await requirePage("staff");
  const [staff, roles, lastSeen, districts] = await Promise.all([
    prisma.staff.findMany({ orderBy: { createdAt: "asc" }, include: { user: true, role: true } }),
    prisma.role.findMany({ orderBy: { createdAt: "asc" }, select: { id: true, name: true } }),
    prisma.auditLog.groupBy({ by: ["staffId"], _max: { createdAt: true } }),
    prisma.location.findMany({ where: { level: "DISTRICT" }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const seen = new Map(lastSeen.map((l) => [l.staffId, l._max.createdAt]));
  const districtName = new Map(districts.map((d) => [d.id, d.name]));
  const inUse = roles
    .map((r) => ({ name: r.name, n: staff.filter((s) => s.roleId === r.id).length }))
    .filter((r) => r.n > 0)
    .sort((a, b) => b.n - a.n);
  return (
    <>
      <PageHeader title="Staff" />
      <StaffManager
        canEdit={canEdit}
        roles={roles}
        districts={districts}
        rows={staff.map((s) => ({
          id: s.id,
          name: s.user.name,
          email: s.user.email,
          phone: s.user.phone,
          roleId: s.roleId,
          roleName: s.role.name,
          active: s.active,
          districtScope: s.districtScope,
          districtScopeLabel: s.districtScope ? districtName.get(s.districtScope) ?? s.districtScope : null,
          isSelf: s.userId === ctx.userId,
          lastActive: seen.get(s.id)?.toISOString() ?? null,
        }))}
      />
      <section className="card acct-card" style={{ padding: 18 }}>
        <div className="card-head" style={{ padding: 0, flexWrap: "wrap" }}>
          <h2>Roles in use</h2>
          <Link href="/admin/roles" style={{ color: "var(--brand-text)", fontWeight: 600, fontSize: 13 }}>
            Manage roles &amp; permissions ›
          </Link>
        </div>
        <div className="actions" style={{ gap: 8, flexWrap: "wrap" }}>
          {inUse.map((r) => (
            <span key={r.name} className="badge chip-cat" style={{ gap: 6 }}>
              {r.name} <b>{r.n}</b>
            </span>
          ))}
        </div>
      </section>
    </>
  );
}
