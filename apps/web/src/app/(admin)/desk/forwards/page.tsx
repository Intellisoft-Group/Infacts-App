import { prisma } from "@/lib/prisma";
import { requirePage } from "@/lib/admin-guard";
import { Kpi, PageHeader, fmtNum } from "@/components/admin/ui";
import ResourceManager from "@/components/admin/ResourceManager";

export const metadata = { title: "Reader forwards" };
export const dynamic = "force-dynamic";

const VERDICTS = ["CHECKING", "TRUE", "FALSE", "MISLEADING", "UNVERIFIED"].map((v) => ({ value: v, label: v.charAt(0) + v.slice(1).toLowerCase() }));

export default async function ForwardsPage() {
  const { canEdit } = await requirePage("forwards");
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const fwd = {
    OR: [{ claimText: { not: null } }, { claimUrl: { not: null } }, { imageUrl: { not: null } }],
  };
  const [today, checking, all, answered] = await Promise.all([
    prisma.factCheckClaim.count({ where: { ...fwd, createdAt: { gte: start } } }),
    prisma.factCheckClaim.count({ where: { ...fwd, verdict: "CHECKING" } }),
    prisma.factCheckClaim.count({ where: fwd }),
    prisma.factCheckClaim.count({ where: { ...fwd, verdict: { not: "CHECKING" } } }),
  ]);
  const rate = all ? Math.round((answered / all) * 100) : 0;
  return (
    <>
      <PageHeader title="Reader forwards" />
      <div className="grid-kpi">
        <Kpi compact label="New today" value={fmtNum(today)} />
        <Kpi compact label="Waiting for a verdict" value={fmtNum(checking)} alert={checking > 0} />
        <Kpi compact label="Answered" value={`${rate}%`} hint={`${fmtNum(answered)} of ${fmtNum(all)}`} />
        <Kpi compact label="All forwards" value={fmtNum(all)} />
      </div>
      <ResourceManager
        resource="forwards"
        title="Claims, newest first"
        canEdit={canEdit}
        createLabel="Log forward"
        emptyText="No forwards yet"
        columns={[
          { key: "claimText", label: "Claim", type: "clip" },
          { key: "claimUrl", label: "Link", type: "link" },
          { key: "imageUrl", label: "Image", type: "link" },
          { key: "createdAt", label: "First seen", type: "date" },
          { key: "verdict", label: "Verdict", type: "badge" },
        ]}
        fields={[
          { key: "claimText", label: "Forwarded text", type: "textarea", full: true },
          { key: "claimUrl", label: "Link", type: "url" },
          { key: "imageUrl", label: "Image URL", type: "url" },
          { key: "verdict", label: "Verdict", type: "select", options: VERDICTS, default: "CHECKING" },
          { key: "verdictNote", label: "Debunk note", type: "textarea", full: true },
        ]}
        rowActions={[
          { label: "Misleading", tone: "danger", body: { verdict: "MISLEADING" }, when: { key: "verdict", in: ["CHECKING", "UNVERIFIED"] } },
          { label: "True", tone: "success", body: { verdict: "TRUE" }, when: { key: "verdict", in: ["CHECKING", "UNVERIFIED"] } },
        ]}
        filters={[{ key: "verdict", label: "Verdict", options: VERDICTS }]}
      />
    </>
  );
}