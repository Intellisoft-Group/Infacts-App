import Link from "next/link";
import { redirect } from "next/navigation";
import { canView } from "@/lib/auth";
import { getStaffFromCookie, levelOf } from "@/lib/admin-guard";
import { getDashboardView, timeAgo } from "@/lib/admin-data";
import { staffLoginHref } from "@/lib/staff-paths";
import { BarChart, Icon, Kpi, PageHeader, fmtCompact, fmtNum } from "@/components/admin/ui";

export const metadata = { title: "Dashboard" };
export const dynamic = "force-dynamic";

function greeting() {
  const h = Number(new Date().toLocaleString("en-IN", { hour: "numeric", hour12: false, timeZone: "Asia/Kolkata" }));
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ denied?: string }> }) {
  const sp = await searchParams;
  const ctx = await getStaffFromCookie();
  if (!ctx) redirect(staffLoginHref("/admin"));
  const first = (ctx.name ?? ctx.email ?? "team").split(/[\s@]/)[0] || "team";
  const allowed = canView(levelOf(ctx, "dashboard"));
  if (!allowed) {
    return (
      <>
        <PageHeader title={`Welcome, ${first}`} subtitle={`Signed in as ${ctx.roleName}`} />
        {sp.denied && <div className="alert warn">Your role does not have access to “{sp.denied}”.</div>}
        <div className="card card-pad muted">Use the menu to open the areas your role can access.</div>
      </>
    );
  }
  const d = await getDashboardView();
  const today = new Date().toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
  const canPosts = canView(levelOf(ctx, "posts"));
  const canEditor = canView(levelOf(ctx, "editor"));
  const canReview = canView(levelOf(ctx, "review"));

  return (
    <>
      <PageHeader title={`${greeting()}, ${first}`} subtitle={`${today} · ${ctx.roleName}`}>
        {canPosts && (
          <form action="/admin/posts" method="get" className="dash-search">
            <Icon name="search" />
            <input name="q" aria-label="Search posts" placeholder="Search posts, reporters…" />
          </form>
        )}
        {canEditor && (
          <Link href="/admin/posts/new" className="btn primary" style={{ gap: 6 }}>
            + New post
          </Link>
        )}
      </PageHeader>
      {sp.denied && <div className="alert warn">Your role does not have access to “{sp.denied}”.</div>}

      <section className="grid-kpi">
        <Kpi
          label="Published today"
          value={fmtNum(d.publishedToday)}
          hint={`${d.publishedDelta >= 0 ? "+" : ""}${d.publishedDelta} vs yesterday`}
          tone={d.publishedDelta >= 0 ? "up" : "warn"}
        />
        <Kpi
          label="Waiting for review"
          value={fmtNum(d.waiting)}
          hint={d.older30 ? `${d.older30} older than 30 min` : "Queue is on time"}
          tone={d.older30 ? "warn" : "up"}
          href={canReview ? "/admin/review" : undefined}
        />
        <Kpi
          label="Daily active readers"
          value={fmtCompact(d.readers)}
          hint={d.weekDeltaPct === null ? "No prior week yet" : `${d.weekDeltaPct >= 0 ? "+" : ""}${d.weekDeltaPct}% this week`}
          tone={d.weekDeltaPct === null ? undefined : d.weekDeltaPct >= 0 ? "up" : "warn"}
        />
        <Kpi label="Push sent today" value={fmtNum(d.pushToday)} hint="Daily cap 8 per reader" />
      </section>

      <section className="two-col">
        <div className="card card-pad stack" style={{ gap: 14 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <h2 style={{ margin: 0 }}>Card views · last 7 days</h2>
            <span className="aside" style={{ fontSize: 12.5, color: "var(--grey-600)" }}>
              counted views
            </span>
          </div>
          <BarChart data={d.series.map((s) => ({ label: s.day, value: s.views }))} />
        </div>
        <div className="card card-pad stack" style={{ gap: 12 }}>
          <h2 style={{ margin: 0 }}>Top stories today</h2>
          {d.top.length === 0 && <div className="empty">No published stories yet</div>}
          {d.top.map((t, i) => {
            const inner = (
              <>
                <span className="rank">{i + 1}</span>
                <span style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
                  <span style={{ fontSize: 13.5, fontWeight: 600, lineHeight: 1.35 }}>{t.title}</span>
                  <span className="cell-sub">
                    {t.category} · {t.langs.join(" + ") || "—"}
                  </span>
                </span>
              </>
            );
            return canEditor || canPosts ? (
              <Link key={t.id} href={`/admin/posts/${t.id}`} style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
                {inner}
              </Link>
            ) : (
              <div key={t.id} style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
                {inner}
              </div>
            );
          })}
        </div>
      </section>

      {canReview && (
        <section className="card" style={{ paddingTop: 18, paddingBottom: 6 }}>
          <div className="card-head" style={{ paddingTop: 0 }}>
            <h2>Waiting for review</h2>
            <Link href="/admin/review" className="link" style={{ fontSize: 13 }}>
              Open queue ›
            </Link>
          </div>
          <div className="table-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th style={{ width: "34%" }}>Headline</th>
                  <th>Reporter</th>
                  <th>Location</th>
                  <th>Category</th>
                  <th>Submitted</th>
                  <th style={{ textAlign: "right" }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {d.queue.map((q) => (
                  <tr key={q.id}>
                    <td className="cell-title">{q.title}</td>
                    <td>{q.reporter}</td>
                    <td className="muted">{q.location}</td>
                    <td>
                      <span className="badge chip-cat">{q.category}</span>
                    </td>
                    <td className="muted">{timeAgo(q.createdAt)}</td>
                    <td>
                      <div className="row-actions">
                        <Link href="/admin/review" className="btn sm">
                          Review
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {d.queue.length === 0 && <div className="empty">Nothing is waiting for review.</div>}
          </div>
        </section>
      )}
    </>
  );
}
