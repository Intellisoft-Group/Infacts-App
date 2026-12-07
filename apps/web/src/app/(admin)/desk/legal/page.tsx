import { prisma } from "@/lib/prisma";
import { requirePage } from "@/lib/admin-guard";
import { bestEdition } from "@/lib/serializers";
import { Badge, EmptyState, Kpi, PageHeader, fmtDate } from "@/components/admin/ui";
import ActionButton from "@/components/admin/ActionButton";

export const metadata = { title: "Legal holds & notices" };
export const dynamic = "force-dynamic";

export default async function LegalPage() {
  const { canEdit } = await requirePage("legal");
  const [held, recent] = await Promise.all([
    prisma.story.findMany({ where: { legalHold: true }, include: { editions: true }, orderBy: { updatedAt: "desc" } }),
    prisma.story.findMany({
      where: { legalHold: false, status: { in: ["PUBLISHED", "ARCHIVED"] } },
      include: { editions: true },
      orderBy: { updatedAt: "desc" },
      take: 25,
    }),
  ]);
  return (
    <>
      <PageHeader title="Legal holds & notices" />
      <div className="grid-kpi">
        <Kpi compact label="On hold" value={held.length} alert={held.length > 0} />
        <Kpi compact label="Stories you can hold" value={recent.length} hint="25 most recent" />
      </div>
      <section className="card">
        <div className="card-head">
          <h2>On hold</h2>
          <span className="aside">Released only by legal</span>
        </div>
        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Story</th>
                <th>Status</th>
                <th>Hold placed</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {held.map((s) => (
                <tr key={s.id}>
                  <td>
                    <span className="cell-title">{bestEdition(s)?.headline}</span>
                  </td>
                  <td>
                    <Badge>{s.status}</Badge> <span className="badge error">Legal hold</span>
                  </td>
                  <td className="small muted">{fmtDate(s.updatedAt)}</td>
                  <td>
                    {canEdit && (
                      <div className="row-actions">
                        <ActionButton label="Release hold" tone="success" url={`/api/v1/admin/stories/${s.id}`} body={{ legalHold: false }} confirm="Release the legal hold?" />
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {held.length === 0 && <EmptyState title="No active holds" hint="Court orders and takedowns appear here once a hold is placed." />}
        </div>
      </section>
      <section className="card">
        <div className="card-head">
          <h2>Put a story on legal hold</h2>
          <span className="aside">Held stories are locked until legal releases them</span>
        </div>
        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Story</th>
                <th>Status</th>
                <th>Updated</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {recent.map((s) => (
                <tr key={s.id}>
                  <td>
                    <span className="cell-title">{bestEdition(s)?.headline}</span>
                  </td>
                  <td>
                    <Badge>{s.status}</Badge>
                  </td>
                  <td className="small muted">{fmtDate(s.updatedAt)}</td>
                  <td>
                    {canEdit && (
                      <div className="row-actions">
                        <ActionButton label="Place hold" tone="danger" url={`/api/v1/admin/stories/${s.id}`} body={{ legalHold: true }} confirm="Place a legal hold? The story will be hidden from the app." />
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {recent.length === 0 && <EmptyState title="No published stories" />}
        </div>
      </section>
    </>
  );
}