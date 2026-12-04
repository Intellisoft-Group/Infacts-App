import { prisma } from "@/lib/prisma";
import { requirePage } from "@/lib/admin-guard";
import { pendingByUser } from "@/lib/admin-data";
import { getPayRules } from "@/lib/settings";
import { Badge, EmptyState, Kpi, PageHeader, fmtDate, fmtInr, fmtNum } from "@/components/admin/ui";
import ActionButton from "@/components/admin/ActionButton";

export const metadata = { title: "Payouts" };
export const dynamic = "force-dynamic";

export default async function PayoutsPage() {
  const { canEdit } = await requirePage("payouts");
  const [rules, pending, batches] = await Promise.all([
    getPayRules(),
    pendingByUser(),
    prisma.payoutBatch.findMany({ orderBy: { createdAt: "desc" }, take: 30, include: { _count: { select: { earnings: true } } } }),
  ]);
  const pendingTotal = pending.reduce((a, p) => a + p.amountInr, 0);
  const eligible = pending.filter((p) => p.eligible);

  return (
    <>
      <PageHeader title="Payouts" subtitle={`₹${rules.perThousandViewsINR} per 1,000 counted views · min ₹${rules.minPayoutINR} · paid every ${rules.payoutDay}`}>
        {canEdit && (
          <ActionButton
            small={false}
            tone="primary"
            label={`Generate batch (${eligible.length})`}
            method="POST"
            url="/api/v1/admin/payouts"
            body={{ action: "generate" }}
            confirm="Bundle all eligible earnings into a new payout batch?"
          />
        )}
      </PageHeader>
      <div className="grid-kpi">
        <Kpi label="Accruing (unbatched)" value={fmtInr(Math.round(pendingTotal))} />
        <Kpi label="Eligible reporters" value={fmtNum(eligible.length)} hint="≥ min payout and UPI on file" />
        <Kpi label="Open batches" value={fmtNum(batches.filter((b) => b.status !== "PAID" && b.status !== "FAILED").length)} />
      </div>
      <div className="stack">
        <div className="card">
          <div className="card-head">
            <h2>Accruing earnings</h2>
            <span className="aside">Unbatched · counted views only</span>
          </div>
          <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Reporter</th>
                <th>UPI</th>
                <th className="num">Views</th>
                <th className="num">Amount</th>
                <th>Eligibility</th>
              </tr>
            </thead>
            <tbody>
              {pending.map((p) => (
                <tr key={p.userId}>
                  <td>
                    <span className="cell-title">{p.name}</span>
                  </td>
                  <td>{p.upiId ?? <span className="muted">missing</span>}</td>
                  <td className="num">{fmtNum(p.views)}</td>
                  <td className="num">{fmtInr(p.amountInr)}</td>
                  <td>
                    <Badge tone={p.eligible ? "success" : "warning"}>{p.eligible ? "Eligible" : p.upiId ? "Below minimum" : "No UPI"}</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {pending.length === 0 && <EmptyState title="No accruing earnings" />}
          </div>
        </div>

        <div className="card">
          <div className="card-head">
            <h2>Batches</h2>
            <span className="aside">Newest first</span>
          </div>
          <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Week of</th>
                <th>Notes</th>
                <th className="num">Lines</th>
                <th className="num">Total</th>
                <th>Status</th>
                <th>Paid</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {batches.map((b) => (
                <tr key={b.id}>
                  <td>{fmtDate(b.weekOf, false)}</td>
                  <td className="muted">{b.notes ?? "—"}</td>
                  <td className="num">{b._count.earnings}</td>
                  <td className="num">{fmtInr(b.totalInr)}</td>
                  <td>
                    <Badge>{b.status}</Badge>
                  </td>
                  <td className="small muted">{fmtDate(b.paidAt)}</td>
                  <td>
                    {canEdit && (b.status === "PENDING" || b.status === "PROCESSING") && (
                      <div className="row-actions">
                        {b.status === "PENDING" && <ActionButton label="Processing" url={`/api/v1/admin/payouts/${b.id}`} body={{ status: "PROCESSING" }} />}
                        <ActionButton label="Mark paid" tone="success" url={`/api/v1/admin/payouts/${b.id}`} body={{ status: "PAID" }} confirm="Confirm that all UPI transfers for this batch were sent?" />
                        <ActionButton label="Failed" tone="danger" url={`/api/v1/admin/payouts/${b.id}`} body={{ status: "FAILED" }} confirm="Mark failed and release earnings back to the pool?" />
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {batches.length === 0 && <EmptyState title="No batches yet" />}
          </div>
        </div>
      </div>
    </>
  );
}
