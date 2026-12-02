import { requirePage } from "@/lib/admin-guard";
import { PageHeader } from "@/components/admin/ui";

export const metadata = { title: "Exports" };

const EXPORTS = [
  { type: "stories", title: "Stories", desc: "All stories with status, reach and engagement counts" },
  { type: "users", title: "Users", desc: "Readers, reporters and staff (contains personal data)" },
  { type: "earnings", title: "Reporter earnings", desc: "Per-story earning lines with payout batch" },
  { type: "payouts", title: "Payout batches", desc: "Weekly payout batches and their status" },
  { type: "campaigns", title: "Campaigns", desc: "Ad campaigns with impressions, clicks and budget" },
  { type: "reports", title: "Content reports", desc: "Reader flags on stories" },
  { type: "grievances", title: "Grievances", desc: "Reader complaints and feedback" },
  { type: "claims", title: "Fact-check claims", desc: "Claims and verdicts" },
];

export default async function ExportsPage() {
  await requirePage("exports");
  return (
    <>
      <PageHeader title="Data exports" />
      <div className="soft-grid-sm">
        {EXPORTS.map((e) => (
          <div className="card acct-card" key={e.type}>
            <h2>{e.title}</h2>
            <p className="muted" style={{ minHeight: 40, margin: 0, fontSize: 13 }}>
              {e.desc}
            </p>
            <a className="btn dark sm" href={`/api/v1/admin/exports?type=${e.type}`} download>
              ⇩ Download CSV
            </a>
          </div>
        ))}
      </div>
    </>
  );
}
