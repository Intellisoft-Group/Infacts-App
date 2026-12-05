import { prisma } from "@/lib/prisma";
import { requirePage } from "@/lib/admin-guard";
import { getAdEveryN, getLegalDocs, getPayRules } from "@/lib/settings";
import { tokens } from "@/lib/tokens";
import { PageHeader, TabsNav, EmptyState } from "@/components/admin/ui";
import SettingsForm from "@/components/admin/SettingsForm";

export const metadata = { title: "Platform settings" };
export const dynamic = "force-dynamic";

const fmtTime = (d: Date) =>
  d.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kolkata" });

const ACTION_LABEL = (a: string) => {
  const s = a.replace(/[:._]/g, " ").trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
};

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { canEdit } = await requirePage("settings");
  const { tab } = await searchParams;
  const audit = tab === "audit";

  const tabs = [
    { label: "Platform settings", href: "/desk/settings", active: !audit },
    { label: "Audit log", href: "/desk/settings?tab=audit", active: audit },
  ];

  if (audit) {
    const rows = await prisma.auditLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 200,
      include: { staff: { include: { user: { select: { name: true } } } } },
    });
    return (
      <>
        <PageHeader title="Audit log" />
        <TabsNav tabs={tabs} />
        <section className="card">
          <div className="card-head">
            <h2>Recent activity</h2>
            <span className="aside">Kept 2 years · cannot be edited · latest {rows.length}</span>
          </div>
          <div className="table-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Who</th>
                  <th>Action</th>
                  <th>Area</th>
                  <th>Item</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="muted" style={{ whiteSpace: "nowrap" }}>
                      {fmtTime(r.createdAt)}
                    </td>
                    <td>
                      <span className="cell-title">{r.staff?.user?.name ?? "System"}</span>
                    </td>
                    <td>{ACTION_LABEL(r.action)}</td>
                    <td>{r.area ? <span className="badge chip-cat">{r.area}</span> : "—"}</td>
                    <td className="muted">{r.entityId ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length === 0 && <EmptyState title="No activity recorded yet" />}
          </div>
        </section>
      </>
    );
  }

  const [adEvery, pay, legal, rows] = await Promise.all([
    getAdEveryN(),
    getPayRules(),
    getLegalDocs(),
    prisma.appSetting.findMany({
      where: {
        key: {
          notIn: [
            "ads.oneAdEveryNCards",
            "pay.rules",
            "legal.about",
            "legal.privacy",
            "legal.terms",
            "legal.contact",
          ],
        },
      },
      orderBy: { key: "asc" },
    }),
  ]);
  return (
    <>
      <PageHeader title="Platform settings" />
      <TabsNav tabs={tabs} />
      <SettingsForm
        canEdit={canEdit}
        adEvery={adEvery}
        pay={pay}
        legal={legal}
        range={[tokens.ads.adminRange[0], tokens.ads.adminRange[1]]}
        others={rows.filter((r) => !r.key.startsWith("ads.")).map((r) => ({ key: r.key, value: r.value }))}
      />
    </>
  );
}
