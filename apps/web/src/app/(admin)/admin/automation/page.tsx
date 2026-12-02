import { prisma } from "@/lib/prisma";
import { requirePage } from "@/lib/admin-guard";
import { Badge, EmptyState, Kpi, PageHeader, fmtCompact } from "@/components/admin/ui";
import ActionButton from "@/components/admin/ActionButton";
import FeedPublisherTree from "@/components/admin/FeedPublisherTree";
import { feedDisplayName } from "@/lib/feed-label";

export const metadata = { title: "Automation feeds" };
export const dynamic = "force-dynamic";

export default async function AutomationPage() {
  const { canEdit } = await requirePage("automation");
  const [feeds, publishers, pending, failed, published, recent] = await Promise.all([
    prisma.sourceFeed.count(),
    prisma.sourcePublisher.count(),
    prisma.ingestItem.count({ where: { OR: [{ ingestStatus: "PENDING" }, { ingestStatus: "FAILED" }] } }),
    prisma.ingestItem.count({ where: { ingestStatus: "FAILED" } }),
    prisma.ingestItem.count({ where: { publishStatus: "PUBLISHED" } }),
    prisma.ingestItem.findMany({
      orderBy: { fetchedAt: "desc" },
      take: 30,
      include: {
        sourceFeed: { include: { publisher: { select: { name: true } } } },
        location: true,
        category: true,
        story: true,
      },
    }),
  ]);

  return (
    <>
      <PageHeader
        title="Automation feeds"
        subtitle="Group feeds by news company (RSS/Atom, news-sitemap, XML sitemap, JSON Feed). Each feed keeps its language and category."
      >
        {canEdit && (
          <>
            <ActionButton label="Fetch due feeds" method="POST" url="/api/v1/admin/automation" body={{ action: "ingestDue" }} small={false} />
            <ActionButton label="Process queue" method="POST" url="/api/v1/admin/automation" body={{ action: "processPending" }} tone="primary" small={false} />
          </>
        )}
      </PageHeader>

      <div className="grid-kpi">
        <Kpi compact label="Publishers" value={fmtCompact(publishers)} />
        <Kpi compact label="Feed sources" value={fmtCompact(feeds)} />
        <Kpi compact label="Queued / failed" value={fmtCompact(pending)} />
        <Kpi compact label="Auto-published" value={fmtCompact(published)} />
      </div>

      <FeedPublisherTree canEdit={canEdit} />

      <section className="card">
        <div className="card-head">
          <h2>Recent ingest items</h2>
          <span className="aside">{recent.length} newest</span>
        </div>
        {recent.length === 0 ? (
          <div style={{ padding: 18 }}>
            <EmptyState title="No ingest items yet" hint="Run the feed fetch job after adding approved feed or sitemap sources." />
          </div>
        ) : (
          <div className="table-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Title</th>
                  <th>Feed</th>
                  <th>Status</th>
                  <th>Location</th>
                  <th>Image</th>
                  <th>Story</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {recent.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <div className="cell-title clip">{item.rawTitle}</div>
                      <div className="cell-sub clip">{item.sourceUrl}</div>
                    </td>
                    <td>
                      <span className="cell-title">{feedDisplayName(item.sourceFeed)}</span>
                      <div className="cell-sub">
                        {item.sourceFeed.language.toUpperCase()}
                        {item.sourceFeed.trusted ? " · Trusted" : " · Review-first"}
                      </div>
                    </td>
                    <td>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                        <Badge>{item.ingestStatus}</Badge>
                        <Badge tone={item.publishStatus === "PUBLISHED" ? "success" : "warning"}>{item.publishStatus}</Badge>
                        {item.imageOrigin && (
                          <Badge tone={item.imageOrigin === "BRAND_PLACEHOLDER" || item.imageOrigin === "FALLBACK_STOCK" ? "warning" : "default"}>
                            {item.imageOrigin === "BRAND_PLACEHOLDER" ? "Brand cover" : item.imageOrigin}
                          </Badge>
                        )}
                      </div>
                    </td>
                    <td>{item.location?.name ?? "—"}</td>
                    <td>{item.bunnyImageUrl ? <a href={item.bunnyImageUrl} target="_blank" rel="noreferrer">Bunny</a> : "—"}</td>
                    <td>{item.story ? <a href={`/admin/posts/${item.story.id}`}>Open</a> : "—"}</td>
                    <td>
                      {canEdit && (
                        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                          <ActionButton label="Process" method="POST" url={`/api/v1/admin/automation/${item.id}`} body={{ action: "process" }} />
                          {item.story && item.publishStatus !== "PUBLISHED" && (
                            <ActionButton
                              label="Publish"
                              method="POST"
                              url={`/api/v1/admin/automation/${item.id}`}
                              body={{ action: "publish" }}
                              tone="primary"
                              confirm="Publish this automated story now?"
                            />
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
