import { prisma } from "@/lib/prisma";
import { requirePage } from "@/lib/admin-guard";
import { Badge, EmptyState, PageHeader, fmtInr, fmtNum } from "@/components/admin/ui";
import ActionButton from "@/components/admin/ActionButton";
import { timeAgo } from "@/lib/admin-data";
import { publicMediaUrl } from "@/lib/media-url";

export const metadata = { title: "Contributors" };
export const dynamic = "force-dynamic";

const initials = (n?: string | null) =>
  (n ?? "?")
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

export default async function ContributorsPage() {
  const { canEdit } = await requirePage("reporters");
  const users = await prisma.user.findMany({
    where: { kind: "CONTRIBUTOR" },
    orderBy: { createdAt: "desc" },
    include: { location: { select: { name: true } }, payoutProfile: { select: { upiId: true } } },
  });
  const ids = users.map((u) => u.id);
  const since = new Date(Date.now() - 30 * 86_400_000);
  const [stories, recent, earnings, apps] = await Promise.all([
    prisma.story.groupBy({ by: ["authorId"], where: { authorId: { in: ids } }, _count: true, _sum: { viewCount: true } }),
    prisma.story.groupBy({
      by: ["authorId", "status"],
      where: { authorId: { in: ids }, createdAt: { gte: since } },
      _count: { _all: true },
    }),
    prisma.earning.groupBy({ by: ["userId"], where: { userId: { in: ids } }, _sum: { amountInr: true } }),
    prisma.contributorApplication.findMany({
      where: { status: { in: ["UNDER_REVIEW", "REJECTED"] } },
      orderBy: { updatedAt: "desc" },
      take: 50,
      include: { user: { select: { phone: true } } },
    }),
  ]);
  const sMap = new Map(stories.map((s) => [s.authorId, s]));
  const eMap = new Map(earnings.map((e) => [e.userId, e._sum.amountInr ?? 0]));
  const month = (id: string) => {
    const rows = recent.filter((r) => r.authorId === id);
    const submitted = rows.reduce((n, r) => n + r._count._all, 0);
    const ok = rows.filter((r) => r.status === "PUBLISHED").reduce((n, r) => n + r._count._all, 0);
    const bad = rows.filter((r) => r.status === "REJECTED").reduce((n, r) => n + r._count._all, 0);
    return { submitted, rate: ok + bad > 0 ? Math.round((ok / (ok + bad)) * 100) : null };
  };
  const pending = apps.filter((a) => a.status === "UNDER_REVIEW");

  return (
    <>
      <PageHeader title="Contributors" />

      <section className="card" style={{ padding: 18 }}>
        <h2 style={{ margin: "0 0 12px", fontSize: 16 }}>New applications · {pending.length}</h2>
        {apps.length === 0 ? (
          <EmptyState title="No applications waiting" />
        ) : (
          <div className="card-grid">
            {apps.map((a) => (
              <div key={a.id} className="person-card">
                <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                  <span className="person-avatar">{initials(a.fullName)}</span>
                  <span style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
                    <span className="cell-title">{a.fullName ?? "—"}</span>
                    <span className="cell-sub">
                      {a.city ?? "—"} · applied {timeAgo(a.updatedAt)} · {a.user.phone ?? ""}
                    </span>
                  </span>
                </div>
                <div className="actions" style={{ gap: 6, flexWrap: "wrap" }}>
                  <Badge>{a.status}</Badge>
                  {a.languages.map((l) => (
                    <span key={l} className="badge chip-cat">
                      {l.toUpperCase()}
                    </span>
                  ))}
                </div>
                {a.rejectReason && <span className="muted small">{a.rejectReason}</span>}
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 4 }}>
                  {(
                    [
                      ["ID front", publicMediaUrl(a.idFrontUrl)],
                      ["ID back", publicMediaUrl(a.idBackUrl)],
                      ["Selfie", publicMediaUrl(a.selfieUrl)],
                    ] as const
                  ).map(([label, href]) =>
                    href ? (
                      <a
                        key={label}
                        href={href}
                        target="_blank"
                        rel="noreferrer"
                        title={label}
                        style={{
                          display: "block",
                          width: 52,
                          height: 52,
                          borderRadius: 8,
                          overflow: "hidden",
                          border: "1px solid var(--line-soft)",
                        }}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={href} alt={label} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                      </a>
                    ) : (
                      <span key={label} className="muted small" style={{ fontSize: 11 }}>
                        No {label}
                      </span>
                    ),
                  )}
                </div>
                {canEdit && (
                  <div className="actions" style={{ flexWrap: "wrap" }}>
                    <ActionButton
                      label="Approve"
                      tone="success"
                      url={`/api/v1/admin/applications/${a.id}`}
                      body={{ action: "approve" }}
                    />
                    {a.status === "UNDER_REVIEW" && (
                      <ActionButton
                        label="Decline"
                        tone="danger"
                        url={`/api/v1/admin/applications/${a.id}`}
                        body={{ action: "reject" }}
                        promptReason="Reason for rejection?"
                      />
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="card">
        <div className="card-head">
          <h2>Active contributors · {users.length}</h2>
        </div>
        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Contributor</th>
                <th>ID</th>
                <th>Area</th>
                <th className="num">Submitted · 30 days</th>
                <th>Approval rate</th>
                <th className="num">Stories</th>
                <th className="num">Views</th>
                <th className="num">Earned</th>
                <th>UPI</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => {
                const m = month(u.id);
                return (
                  <tr key={u.id}>
                    <td>
                      <div className="cell-person">
                        <span className="person-avatar sm">{initials(u.name)}</span>
                        <span>
                          <span className="cell-title">{u.name ?? "—"}</span>
                          <span className="cell-sub">{u.phone}</span>
                        </span>
                      </div>
                    </td>
                    <td className="small">{u.contributorId ?? "—"}</td>
                    <td>{u.location?.name ?? "—"}</td>
                    <td className="num">{m.submitted}</td>
                    <td>
                      {m.rate === null ? (
                        "—"
                      ) : (
                        <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <span className="progress" style={{ width: 70 }}>
                            <i style={{ width: `${m.rate}%` }} />
                          </span>
                          {m.rate}%
                        </span>
                      )}
                    </td>
                    <td className="num">{fmtNum(sMap.get(u.id)?._count ?? 0)}</td>
                    <td className="num">{fmtNum(sMap.get(u.id)?._sum.viewCount ?? 0)}</td>
                    <td className="num">{fmtInr(Math.round((eMap.get(u.id) ?? 0) * 100) / 100)}</td>
                    <td className="small">{u.payoutProfile?.upiId ?? "—"}</td>
                    <td>
                      <Badge tone={u.onDuty ? "success" : ""}>{u.onDuty ? "On duty" : "Off duty"}</Badge>
                    </td>
                    <td>
                      {canEdit && (
                        <div className="row-actions">
                          <ActionButton
                            label="Revoke"
                            tone="danger"
                            confirm="Revoke contributor access? They keep their reader account."
                            url={`/api/v1/admin/reporters/${u.id}`}
                            body={{ action: "revoke" }}
                          />
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {users.length === 0 && <EmptyState title="No approved contributors yet" />}
        </div>
      </section>
    </>
  );
}
