import { prisma } from "@/lib/prisma";
import { requirePage } from "@/lib/admin-guard";
import { Kpi, PageHeader, fmtNum } from "@/components/admin/ui";
import ResourceManager from "@/components/admin/ResourceManager";

export const metadata = { title: "Open tasks" };
export const dynamic = "force-dynamic";

const STATUSES = ["OPEN", "CLAIMED", "SUBMITTED", "CLOSED"].map((v) => ({ value: v, label: v.charAt(0) + v.slice(1).toLowerCase() }));

export default async function TasksPage() {
  const { canEdit } = await requirePage("tasks");
  const counts = await prisma.task.groupBy({ by: ["status"], _count: { _all: true } });
  const n = (s: string) => counts.find((c: { status: string }) => c.status === s)?._count._all ?? 0;
  return (
    <>
      <PageHeader title="Open tasks" />
      <div className="grid-kpi">
        <Kpi compact label="Open" value={fmtNum(n("OPEN"))} />
        <Kpi compact label="Claimed" value={fmtNum(n("CLAIMED"))} />
        <Kpi compact label="Submitted" value={fmtNum(n("SUBMITTED"))} alert={n("SUBMITTED") > 0} />
        <Kpi compact label="Closed" value={fmtNum(n("CLOSED"))} />
      </div>
      <ResourceManager
        resource="tasks"
        title="Tasks"
        canEdit={canEdit}
        createLabel="Post a task"
        emptyText="No tasks posted"
        columns={[
          { key: "title", label: "Task", type: "strong" },
          { key: "location.name", label: "Area", type: "muted" },
          { key: "payHintInr", label: "Pay hint", type: "inr" },
          { key: "dueAt", label: "Due", type: "date" },
          { key: "claimedBy.name", label: "Claimed by", type: "muted" },
          { key: "status", label: "Status", type: "badge" },
        ]}
        fields={[
          { key: "title", label: "Title", required: true, full: true },
          { key: "description", label: "Brief (what to cover)", type: "textarea" },
          { key: "locationId", label: "Area", optionsFrom: { resource: "locations", labelKey: "name" } },
          { key: "payHintInr", label: "Pay hint (₹)", type: "number" },
          { key: "dueAt", label: "Due", type: "datetime" },
          { key: "status", label: "Status", type: "select", options: STATUSES, default: "OPEN" },
        ]}
        rowActions={[
          { label: "Close", body: { status: "CLOSED" }, when: { key: "status", in: ["OPEN", "CLAIMED", "SUBMITTED"] } },
          { label: "Reopen", body: { status: "OPEN" }, when: { key: "status", in: ["CLOSED"] } },
        ]}
        filters={[{ key: "status", label: "Status", options: STATUSES }]}
      />
    </>
  );
}