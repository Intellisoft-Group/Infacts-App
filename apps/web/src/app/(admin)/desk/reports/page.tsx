import { prisma } from "@/lib/prisma";
import { requirePage } from "@/lib/admin-guard";
import { Kpi, PageHeader, fmtNum } from "@/components/admin/ui";
import ResourceManager from "@/components/admin/ResourceManager";

export const metadata = { title: "Reported stories" };
export const dynamic = "force-dynamic";

export default async function ReportsPage() {
  const { canEdit } = await requirePage("reports");
  const [open, reviewing, actioned, stories] = await Promise.all([
    prisma.storyReport.count({ where: { status: "open" } }),
    prisma.storyReport.count({ where: { status: "reviewing" } }),
    prisma.storyReport.count({ where: { status: "actioned" } }),
    prisma.storyReport.groupBy({ by: ["storyId"], where: { status: { in: ["open", "reviewing"] } }, _count: { _all: true } }),
  ]);
  const hidden = stories.filter((s) => s._count._all >= 10).length;
  return (
    <>
      <PageHeader title="Reported stories" />
      <div className="grid-kpi">
        <Kpi compact label="Open reports" value={fmtNum(open)} alert={open > 0} />
        <Kpi compact label="Being reviewed" value={fmtNum(reviewing)} />
        <Kpi compact label="Hidden at 10+ reports" value={fmtNum(hidden)} />
        <Kpi compact label="Actioned" value={fmtNum(actioned)} />
      </div>
      <ResourceManager
        resource="reports"
        title="Reports"
        canEdit={canEdit}
        canDelete={false}
        searchable
        emptyText="No reports — nothing flagged"
        columns={[
          { key: "story.editions.0.headline", label: "Story", type: "clip" },
          { key: "reason", label: "Reason", type: "chip" },
          { key: "details", label: "Reader note", type: "clip" },
          { key: "user.name", label: "Reported by", type: "muted" },
          { key: "createdAt", label: "Reported", type: "date" },
          { key: "status", label: "Status", type: "badge" },
        ]}
        fields={[]}
        rowActions={[
          { label: "Take down", tone: "danger", body: { action: "takedown" }, confirm: "Archive the reported story and mark reports actioned?", when: { key: "status", in: ["open", "reviewing"] } },
          { label: "Keep · dismiss", body: { action: "dismiss" }, when: { key: "status", in: ["open", "reviewing"] } },
          { label: "Reviewing", body: { status: "reviewing" }, when: { key: "status", in: ["open"] } },
        ]}
        filters={[{ key: "status", label: "Status", options: ["open", "reviewing", "dismissed", "actioned"].map((v) => ({ value: v, label: v.charAt(0).toUpperCase() + v.slice(1) })) }]}
      />
    </>
  );
}