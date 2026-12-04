import { requirePage } from "@/lib/admin-guard";
import { getAnalytics } from "@/lib/admin-data";
import { BarChart, EmptyState, HBars, Kpi, PageHeader, fmtNum } from "@/components/admin/ui";

export const metadata = { title: "Analytics" };
export const dynamic = "force-dynamic";

export default async function AnalyticsPage() {
  await requirePage("analytics");
  const a = await getAnalytics(14);
  return (
    <>
      <PageHeader title="Analytics" />
      <div className="grid-kpi">
        <Kpi label="Total views" value={fmtNum(a.totals.views)} />
        <Kpi label="Likes" value={fmtNum(a.totals.likes)} />
        <Kpi label="Dislikes" value={fmtNum(a.totals.dislikes)} />
        <Kpi label="Comments" value={fmtNum(a.totals.comments)} />
        <Kpi label="Saves" value={fmtNum(a.totals.saves)} />
        <Kpi label="Shares" value={fmtNum(a.totals.shares)} />
      </div>
      <section className="card acct-card" style={{ padding: 18 }}>
        <div className="card-head" style={{ padding: 0 }}>
          <h2>Counted views</h2>
          <span className="aside">last 14 days</span>
        </div>
        <BarChart data={a.series.map((d) => ({ label: d.day, value: d.views }))} />
      </section>
      <div className="cols-2">
        <section className="card acct-card" style={{ padding: 18 }}>
          <h2>Top stories</h2>
          <HBars rows={a.top.map((t) => ({ label: t.headline, value: t.views }))} />
        </section>
        <section className="card acct-card" style={{ padding: 18 }}>
          <h2>Views by category</h2>
          <HBars rows={a.categories.map((c) => ({ label: c.name, value: c.views }))} />
        </section>
      </div>
      <div className="cols-2">
        <section className="card acct-card" style={{ padding: 18 }}>
          <h2>Audience</h2>
          <HBars rows={a.users.map((u) => ({ label: u.kind, value: u.count }))} />
          <h2 style={{ marginTop: 14 }}>Story reach</h2>
          <HBars rows={a.reach.map((r) => ({ label: r.reach, value: r.count }))} />
        </section>
        <section className="card">
          <div className="card-head">
            <h2>Ad performance</h2>
            <span className="aside">All campaigns</span>
          </div>
          <div className="table-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Campaign</th>
                  <th className="num">Impr.</th>
                  <th className="num">Clicks</th>
                  <th className="num">CTR</th>
                </tr>
              </thead>
              <tbody>
                {a.campaigns.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <span className="cell-title">{c.name}</span>
                    </td>
                    <td className="num">{fmtNum(c.impressions)}</td>
                    <td className="num">{fmtNum(c.clicks)}</td>
                    <td className="num">{c.ctr}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {a.campaigns.length === 0 && <EmptyState title="No campaigns yet" />}
          </div>
        </section>
      </div>
    </>
  );
}
