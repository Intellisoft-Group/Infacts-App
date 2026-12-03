"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { call, usePrompt, useToast } from "./client";
import { Badge, EmptyState, PageHeader, fmtCompact, fmtDate } from "./ui";

export type QueueStory = {
  id: string;
  headline: string;
  body: string;
  wordCount: number;
  langs: string[];
  lang: string | null;
  author: string | null;
  authorKind: string | null;
  authorSince: string | null;
  stats: { published: number; approval: number | null; avgViews: number } | null;
  category: string | null;
  location: string | null;
  reach: string;
  heroUrl: string | null;
  sourceUrl: string | null;
  origin?: string | null;
  sourceFeed?: string | null;
  autoScore?: number | null;
  imageOrigin?: string | null;
  createdAt: string;
};
export type QueueApp = {
  id: string;
  fullName: string | null;
  phone: string | null;
  city: string | null;
  languages: string[];
  about: string | null;
  status: string;
  updatedAt: string;
  idFrontUrl?: string | null;
  idBackUrl?: string | null;
  selfieUrl?: string | null;
};

function KycThumbs({
  front,
  back,
  selfie,
}: {
  front?: string | null;
  back?: string | null;
  selfie?: string | null;
}) {
  const items: { label: string; href: string | null | undefined }[] = [
    { label: "ID front", href: front },
    { label: "ID back", href: back },
    { label: "Selfie", href: selfie },
  ];
  return (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 6 }}>
      {items.map((it) =>
        it.href ? (
          <a
            key={it.label}
            href={it.href}
            target="_blank"
            rel="noreferrer"
            title={it.label}
            style={{
              display: "block",
              width: 56,
              height: 56,
              borderRadius: 8,
              overflow: "hidden",
              border: "1px solid var(--line-soft)",
              background: "var(--surface-2, #f4f4f5)",
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={it.href} alt={it.label} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          </a>
        ) : (
          <span
            key={it.label}
            className="muted small"
            style={{
              width: 56,
              height: 56,
              borderRadius: 8,
              border: "1px dashed var(--line-soft)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              textAlign: "center",
              padding: 4,
              fontSize: 10,
            }}
          >
            No {it.label}
          </span>
        ),
      )}
    </div>
  );
}

const LANG: Record<string, string> = { te: "Telugu", en: "English", hi: "Hindi" };
const initials = (n?: string | null) =>
  (n ?? "?")
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
const timeShort = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

function Check({ ok, label, detail }: { ok: boolean; label: string; detail: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 13.5, padding: "7px 0", borderTop: "1px solid var(--line-soft)" }}>
      <span
        style={{
          width: 20,
          height: 20,
          borderRadius: 10,
          flexShrink: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: 12,
          fontWeight: 800,
          background: ok ? "var(--success-bg)" : "var(--warning-bg)",
          color: ok ? "var(--success-fg)" : "var(--warning)",
        }}
      >
        {ok ? "✓" : "!"}
      </span>
      <span style={{ fontWeight: 600, minWidth: 120 }}>{label}</span>
      <span className="muted">{detail}</span>
    </div>
  );
}

function DeskChat({ storyId, who, canEdit, focusKey }: { storyId: string; who: string; canEdit: boolean; focusKey: number }) {
  const [msgs, setMsgs] = useState<any[] | null>(null);
  const [text, setText] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const { notify, toastNode } = useToast();
  const load = useCallback(async () => {
    try {
      const r = await call<{ items: any[] }>("GET", `/api/v1/admin/stories/${storyId}/desk`);
      setMsgs(r.items);
    } catch (e) {
      setMsgs([]);
      notify((e as Error).message, true);
    }
  }, [storyId, notify]);
  useEffect(() => {
    setMsgs(null);
    load();
  }, [load]);
  useEffect(() => {
    if (focusKey > 0) inputRef.current?.focus();
  }, [focusKey]);

  return (
    <section className="card acct-card">
      <h2>Chat with reporter</h2>
      <div style={{ display: "flex", flexDirection: "column", gap: 8, maxHeight: 280, overflowY: "auto" }}>
        {msgs === null && <span className="muted small">Loading…</span>}
        {msgs?.length === 0 && <span className="muted small">No messages yet.</span>}
        {msgs?.map((m) => (
          <div
            key={m.id}
            style={{
              alignSelf: m.fromDesk ? "flex-end" : "flex-start",
              maxWidth: "88%",
              background: m.fromDesk ? "var(--ink-admin)" : "var(--canvas)",
              color: m.fromDesk ? "#fff" : "var(--ink)",
              borderRadius: 12,
              padding: "8px 12px",
              fontSize: 13.5,
              display: "flex",
              flexDirection: "column",
              gap: 2,
            }}
          >
            <span style={{ fontSize: 11.5, opacity: 0.7 }}>
              {m.fromDesk ? "You" : m.user?.name ?? "Reporter"} · {timeShort(m.createdAt)}
            </span>
            <span>{m.body}</span>
          </div>
        ))}
      </div>
      {canEdit && (
        <form
          className="actions"
          style={{ flexWrap: "nowrap" }}
          onSubmit={async (e) => {
            e.preventDefault();
            if (!text.trim()) return;
            try {
              await call("POST", `/api/v1/admin/stories/${storyId}/desk`, { body: text });
              setText("");
              load();
            } catch (e2) {
              notify((e2 as Error).message, true);
            }
          }}
        >
          <input ref={inputRef} className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder={`Message ${who}`} />
          <button className="btn dark sm">Send</button>
        </form>
      )}
      {toastNode}
    </section>
  );
}

export default function ReviewQueue({
  stories,
  apps,
  canEdit,
  limit,
  total,
}: {
  stories: QueueStory[];
  apps: QueueApp[];
  canEdit: boolean;
  /** max stories loaded into this view */
  limit?: number;
  /** all stories currently in review (may exceed `limit`) */
  total?: number;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<"stories" | "apps">("stories");
  const [idx, setIdx] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [focusKey, setFocusKey] = useState(0);
  const { notify, toastNode } = useToast();
  const { ask, promptNode } = usePrompt();

  const cur = stories[Math.min(idx, Math.max(0, stories.length - 1))];
  const more = total !== undefined && total > stories.length ? total - stories.length : 0;

  async function run(key: string, fn: () => Promise<unknown>, ok: string) {
    setBusy(key);
    try {
      await fn();
      notify(ok);
      router.refresh();
    } catch (e) {
      notify((e as Error).message, true);
    } finally {
      setBusy(null);
    }
  }
  const patch = (id: string, body: Record<string, unknown>) => call("PATCH", `/api/v1/admin/stories/${id}`, body);
  async function reject(s: QueueStory) {
    const reason = await ask({
      title: "Send back to reporter",
      message: "Reason for sending back to the reporter?",
      placeholder: "What should the reporter fix?",
      multiline: true,
      tone: "danger",
      confirmLabel: "Reject",
    });
    if (reason) run(s.id, () => patch(s.id, { action: "reject", reason }), "Rejected");
  }

  const header =
    tab === "stories" && cur ? (
      <PageHeader
        title={cur.authorKind === "CONTRIBUTOR" ? "Review a contributor story" : "Review a story"}
        subtitle={
          <>
            Review queue › {Math.min(idx, stories.length - 1) + 1} of {stories.length}
            {cur.location ? ` · ${cur.location} desk` : ""}
          </>
        }
      >
        {canEdit && (
          <>
            <button className="btn danger" disabled={busy === cur.id} onClick={() => reject(cur)}>
              Reject
            </button>
            <button className="btn" onClick={() => setFocusKey((k) => k + 1)}>
              Ask for changes
            </button>
            <button className="btn primary" disabled={busy === cur.id} onClick={() => run(cur.id, () => patch(cur.id, { action: "publish" }), "Published")}>
              Publish
            </button>
          </>
        )}
      </PageHeader>
    ) : (
      <PageHeader title="Review queue" subtitle="Approve, return or discuss contributor and staff submissions" />
    );

  return (
    <>
      {header}
      <div className="tabs">
        <button className={`tab${tab === "stories" ? " active" : ""}`} onClick={() => setTab("stories")}>
          Articles in review <span className="n">{total ?? stories.length}</span>
        </button>
        <button className={`tab${tab === "apps" ? " active" : ""}`} onClick={() => setTab("apps")}>
          Reporter applications <span className="n">{apps.length}</span>
        </button>
      </div>

      {tab === "stories" && more > 0 && (
        <div className="alert info">
          Showing the oldest {stories.length}{limit ? ` (limit ${limit})` : ""} of {total} stories in review — {more} more will appear as you clear the queue.
        </div>
      )}

      {tab === "stories" && stories.length === 0 && (
        <div className="card">
          <EmptyState title="The queue is clear" hint="New contributor and staff submissions appear here." />
        </div>
      )}

      {tab === "stories" && cur && (
        <div className="side-layout aside-340">
          <div className="editor-main">
            <section className="card acct-card" style={{ padding: 18 }}>
              <div className="actions" style={{ gap: 8 }}>
                {cur.category && <span className="badge chip-cat">{cur.category}</span>}
                {cur.lang && <span className="badge">{LANG[cur.lang] ?? cur.lang}</span>}
                {cur.origin === "AUTO_RSS" && <Badge tone="info">Auto</Badge>}
                {cur.sourceFeed && <Badge tone="warning">{cur.sourceFeed}</Badge>}
                {cur.imageOrigin === "BRAND_PLACEHOLDER" && <Badge tone="warning">Brand cover</Badge>}
                {cur.imageOrigin === "FALLBACK_STOCK" && <Badge tone="warning">Fallback image</Badge>}
                <span className="muted small">Sent {fmtDate(cur.createdAt)}</span>
              </div>
              <h2 style={{ fontSize: 22, lineHeight: 1.25, fontFamily: "var(--font-space), sans-serif" }}>{cur.headline}</h2>
              <p style={{ margin: 0, fontSize: 15, lineHeight: 1.6, color: "var(--grey-800)" }}>{cur.body}</p>
              <span className="count">
                {cur.wordCount} / 60 combined · {cur.langs.map((l) => l.toUpperCase()).join(" / ")}
              </span>
              {cur.sourceUrl && (
                <a href={cur.sourceUrl} target="_blank" rel="noreferrer" className="small" style={{ color: "var(--info)" }}>
                  Source ↗
                </a>
              )}
            </section>

            {cur.heroUrl && (
              <section className="card acct-card" style={{ padding: 18 }}>
                <h2>Cover</h2>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={cur.heroUrl}
                  alt=""
                  style={{ width: "100%", maxHeight: 320, objectFit: "cover", borderRadius: 12 }}
                  referrerPolicy="no-referrer"
                />
                <div className="muted" style={{ fontSize: 11, marginTop: 6, wordBreak: "break-all" }}>
                  <a href={cur.heroUrl} target="_blank" rel="noreferrer">
                    Open cover URL
                  </a>
                </div>
              </section>
            )}

            <section className="card acct-card" style={{ padding: 18, gap: 4 }}>
              <h2>Automatic checks</h2>
              <Check ok={!!cur.sourceUrl || !!cur.author} label="Source named" detail={cur.sourceUrl ? "Link attached" : cur.author ? `By ${cur.author}` : "No source on record"} />
              <Check ok={!!cur.location} label="Location" detail={cur.location ?? "No main place set"} />
              <Check ok={cur.wordCount > 0 && cur.wordCount <= 60} label="Word limit" detail={`${cur.wordCount} of 60 combined`} />
              <Check ok={!!cur.heroUrl} label="Cover photo" detail={cur.heroUrl ? "Attached" : "No photo attached"} />
              <Check ok={cur.langs.length > 0} label="Languages" detail={cur.langs.map((l) => LANG[l] ?? l).join(", ") || "None"} />
              {cur.origin === "AUTO_RSS" && (
                <Check ok={(cur.autoScore ?? 0) >= 0.7} label="Automation score" detail={cur.autoScore == null ? "Not scored" : String(cur.autoScore)} />
              )}
            </section>

            <section className="card acct-card" style={{ padding: 18 }}>
              <h2>Location &amp; reach</h2>
              <div className="main-place">
                <b>MAIN PLACE</b>
                {cur.location ?? "—"}
              </div>
              <div className="actions" style={{ gap: 8 }}>
                <span className="badge">Reach · {cur.reach.charAt(0) + cur.reach.slice(1).toLowerCase()}</span>
                {canEdit && (
                  <Link href={`/admin/posts/${cur.id}`} className="btn sm">
                    Open in editor
                  </Link>
                )}
              </div>
            </section>
          </div>

          <aside style={{ display: "flex", flexDirection: "column", gap: 16, minWidth: 0 }}>
            {stories.length > 1 && (
              <section className="card acct-card">
                <h2>In the queue</h2>
                <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                  {stories.map((s, i) => (
                    <button
                      key={s.id}
                      onClick={() => setIdx(i)}
                      className="btn"
                      style={{
                        height: "auto",
                        padding: "8px 10px",
                        textAlign: "left",
                        justifyContent: "flex-start",
                        flexDirection: "column",
                        alignItems: "flex-start",
                        gap: 1,
                        borderColor: s.id === cur.id ? "var(--brand)" : undefined,
                        background: s.id === cur.id ? "#FDF6F4" : undefined,
                      }}
                    >
                      <span className="clip" style={{ maxWidth: 280, fontSize: 13, fontWeight: 600 }}>
                        {s.headline}
                      </span>
                      <span className="muted" style={{ fontSize: 11.5, fontWeight: 500 }}>
                        {s.author ?? "Unknown"} · {s.location ?? "no place"}
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            )}

            <section className="card acct-card">
              <h2>{cur.authorKind === "CONTRIBUTOR" ? "Contributor" : "Author"}</h2>
              <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                <span style={{ width: 40, height: 40, borderRadius: 20, background: "var(--chip)", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700, fontSize: 13 }}>
                  {initials(cur.author)}
                </span>
                <span style={{ display: "flex", flexDirection: "column" }}>
                  <b>{cur.author ?? "Unknown"}</b>
                  <span className="muted small">
                    {cur.authorSince ? `Member since ${new Date(cur.authorSince).toLocaleDateString("en-IN", { month: "short", year: "numeric" })}` : "—"}
                    {cur.location ? ` · ${cur.location}` : ""}
                  </span>
                </span>
              </div>
              {cur.stats && (
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  {[
                    ["Published", `${cur.stats.published} ${cur.stats.published === 1 ? "story" : "stories"}`],
                    ["Approval rate", cur.stats.approval === null ? "—" : `${cur.stats.approval}%`],
                    ["Avg views per story", cur.stats.avgViews ? fmtCompact(cur.stats.avgViews) : "—"],
                  ].map(([k, v]) => (
                    <div key={k} style={{ background: "var(--canvas)", borderRadius: 10, padding: "8px 10px", display: "flex", flexDirection: "column", gap: 1 }}>
                      <span className="muted" style={{ fontSize: 11.5 }}>
                        {k}
                      </span>
                      <b style={{ fontSize: 15 }}>{v}</b>
                    </div>
                  ))}
                </div>
              )}
              <Link href="/admin/contributors" className="small" style={{ color: "var(--brand-text)", fontWeight: 600 }}>
                Open contributor profile ›
              </Link>
            </section>

            <DeskChat storyId={cur.id} who={cur.author ?? "reporter"} canEdit={canEdit} focusKey={focusKey} />
          </aside>
        </div>
      )}

      {tab === "apps" && (
        <div className="card">
          <div className="card-head">
            <h2>Reporter applications</h2>
            <span className="aside">{apps.length} waiting</span>
          </div>
          <div className="table-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Applicant</th>
                  <th>City</th>
                  <th>Languages</th>
                  <th>About</th>
                  <th>Status</th>
                  <th>Updated</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {apps.map((a) => (
                  <tr key={a.id}>
                    <td>
                      <div className="cell-title">{a.fullName ?? "—"}</div>
                      <div className="cell-sub">{a.phone}</div>
                      <KycThumbs front={a.idFrontUrl} back={a.idBackUrl} selfie={a.selfieUrl} />
                    </td>
                    <td>{a.city ?? "—"}</td>
                    <td>{a.languages.join(", ") || "—"}</td>
                    <td>
                      <div className="clip small" title={a.about ?? ""}>
                        {a.about ?? "—"}
                      </div>
                    </td>
                    <td>
                      <Badge>{a.status}</Badge>
                    </td>
                    <td className="small muted">{fmtDate(a.updatedAt)}</td>
                    <td>
                      {canEdit && (
                        <div className="row-actions">
                          <button
                            className="btn success sm"
                            disabled={busy === a.id}
                            onClick={() => run(a.id, () => call("PATCH", `/api/v1/admin/applications/${a.id}`, { action: "approve" }), "Approved")}
                          >
                            Approve
                          </button>
                          <button
                            className="btn danger sm"
                            disabled={busy === a.id}
                            onClick={async () => {
                              const reason = await ask({
                                title: "Reject application",
                                message: "Reason for rejection?",
                                placeholder: "Share why this application is being declined…",
                                multiline: true,
                                tone: "danger",
                                confirmLabel: "Reject",
                              });
                              if (reason) {
                                run(
                                  a.id,
                                  () => call("PATCH", `/api/v1/admin/applications/${a.id}`, { action: "reject", reason }),
                                  "Rejected",
                                );
                              }
                            }}
                          >
                            Reject
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {apps.length === 0 && <EmptyState title="No pending applications" />}
          </div>
        </div>
      )}
      {promptNode}
      {toastNode}
    </>
  );
}

