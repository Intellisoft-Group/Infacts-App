import { prisma } from "@/lib/prisma";
import { requirePage } from "@/lib/admin-guard";
import { Kpi, PageHeader, fmtNum } from "@/components/admin/ui";
import ResourceManager from "@/components/admin/ResourceManager";

export const metadata = { title: "Grievance desk" };
export const dynamic = "force-dynamic";

const STATUSES = ["open", "in_progress", "resolved", "closed"].map((v) => ({ value: v, label: v.replace("_", " ").replace(/^./, (c) => c.toUpperCase()) }));

export default async function GrievancePage() {
  const { canEdit } = await requirePage("grievance");
  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);
  const [open, progress, resolved, total] = await Promise.all([
    prisma.grievance.count({ where: { status: "open" } }),
    prisma.grievance.count({ where: { status: "in_progress" } }),
    prisma.grievance.count({ where: { status: { in: ["resolved", "closed"] }, updatedAt: { gte: monthStart } } }),
    prisma.grievance.count(),
  ]);
  return (
    <>
      <PageHeader title="Grievance desk" />
      <div className="grid-kpi">
        <Kpi compact label="Open" value={fmtNum(open)} alert={open > 0} />
        <Kpi compact label="Being investigated" value={fmtNum(progress)} />
        <Kpi compact label="Resolved this month" value={fmtNum(resolved)} />
        <Kpi compact label="All complaints" value={fmtNum(total)} />
      </div>
      <div className="side-layout aside-300">
        <ResourceManager
          resource="grievances"
          title="Grievances"
          canEdit={canEdit}
          canCreate={false}
          canDelete={false}
          emptyText="No grievances"
          columns={[
            { key: "subject", label: "About", type: "clip" },
            { key: "body", label: "Message", type: "clip" },
            { key: "name", label: "From", type: "muted" },
            { key: "phone", label: "Phone", type: "muted" },
            { key: "createdAt", label: "Received", type: "date" },
            { key: "status", label: "Status", type: "badge" },
          ]}
          fields={[{ key: "status", label: "Status", type: "select", required: true, options: STATUSES }]}
          rowActions={[
            { label: "Start", body: { status: "in_progress" }, when: { key: "status", in: ["open"] } },
            { label: "Resolve", tone: "success", body: { status: "resolved" }, when: { key: "status", in: ["open", "in_progress"] } },
          ]}
          filters={[{ key: "status", label: "Status", options: STATUSES }]}
        />
        <aside className="card acct-card" style={{ padding: 18 }}>
          <h2 style={{ fontSize: 16 }}>Process</h2>
          <ol style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 8, fontSize: 13.5 }}>
            <li>Triage new complaints from the reader app</li>
            <li>Assign to editor, legal or support</li>
            <li>Decide and reply to the complainant</li>
            <li>Log the outcome for the monthly report</li>
          </ol>
          <span className="muted small">Auto-acknowledge SMS is roadmap. Deadlines as confirmed by legal counsel.</span>
        </aside>
      </div>
    </>
  );
}