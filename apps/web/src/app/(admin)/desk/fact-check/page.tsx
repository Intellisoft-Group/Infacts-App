import { prisma } from "@/lib/prisma";
import { requirePage } from "@/lib/admin-guard";
import { Kpi, PageHeader, fmtNum } from "@/components/admin/ui";
import ResourceManager from "@/components/admin/ResourceManager";

export const metadata = { title: "Fact-check & corrections" };
export const dynamic = "force-dynamic";

const VERDICTS = ["CHECKING", "TRUE", "FALSE", "MISLEADING", "UNVERIFIED"].map((v) => ({ value: v, label: v.charAt(0) + v.slice(1).toLowerCase() }));

export default async function FactCheckPage() {
  const { canEdit } = await requirePage("factcheck");
  const week = new Date(Date.now() - 7 * 86_400_000);
  const [checking, closed, total, done] = await Promise.all([
    prisma.factCheckClaim.count({ where: { verdict: "CHECKING" } }),
    prisma.factCheckClaim.count({ where: { verdict: { not: "CHECKING" }, updatedAt: { gte: week } } }),
    prisma.factCheckClaim.count(),
    prisma.factCheckClaim.findMany({ where: { verdict: { not: "CHECKING" } }, orderBy: { updatedAt: "desc" }, take: 50, select: { createdAt: true, updatedAt: true } }),
  ]);
  const avgMin = done.length ? Math.round(done.reduce((n, c) => n + (c.updatedAt.getTime() - c.createdAt.getTime()), 0) / done.length / 60_000) : 0;
  const avg = avgMin >= 60 ? `${Math.floor(avgMin / 60)} h ${avgMin % 60} m` : `${avgMin} m`;
  return (
    <>
      <PageHeader title="Fact-check & corrections" />
      <div className="grid-kpi">
        <Kpi compact label="Checking now" value={fmtNum(checking)} alert={checking > 0} />
        <Kpi compact label="Closed this week" value={fmtNum(closed)} />
        <Kpi compact label="Avg time to verdict" value={done.length ? avg : "—"} />
        <Kpi compact label="All claims" value={fmtNum(total)} />
      </div>
      <ResourceManager
        resource="factchecks"
        title="Claims"
        canEdit={canEdit}
        createLabel="Log claim"
        emptyText="No claims yet"
        columns={[
          { key: "claimText", label: "Claim", type: "clip" },
          { key: "user.name", label: "Flagged by", type: "muted" },
          { key: "verdictNote", label: "Explanation", type: "clip" },
          { key: "createdAt", label: "Received", type: "date" },
          { key: "verdict", label: "Verdict", type: "badge" },
        ]}
        fields={[
          { key: "claimText", label: "Claim", type: "textarea", full: true },
          { key: "claimUrl", label: "Claim URL", type: "url" },
          { key: "verdict", label: "Verdict", type: "select", options: VERDICTS, default: "CHECKING" },
          { key: "verdictNote", label: "Explanation shown to the reader", type: "textarea", full: true },
        ]}
        rowActions={[
          { label: "True", tone: "success", body: { verdict: "TRUE" }, when: { key: "verdict", in: ["CHECKING", "UNVERIFIED"] } },
          { label: "False", tone: "danger", body: { verdict: "FALSE" }, when: { key: "verdict", in: ["CHECKING", "UNVERIFIED"] } },
          { label: "Misleading", body: { verdict: "MISLEADING" }, when: { key: "verdict", in: ["CHECKING", "UNVERIFIED"] } },
        ]}
        filters={[{ key: "verdict", label: "Verdict", options: VERDICTS }]}
      />
    </>
  );
}