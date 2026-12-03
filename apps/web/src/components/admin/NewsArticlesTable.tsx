"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Badge, EmptyState, fmtCompact } from "./ui";
import ActionButton from "./ActionButton";
import { call, usePrompt, useToast } from "./client";

export type NewsArticleRow = {
  id: string;
  status: string;
  headline: string;
  category: string;
  author: string;
  langs: string;
  location: string;
  heroUrl: string | null;
  tint: string;
  breaking: boolean;
  legalHold: boolean;
  live: boolean;
  viewCount: number;
  likeCount: number;
  dislikeCount: number;
  commentCount: number;
  shareCount: number;
  subLine: string;
};

export default function NewsArticlesTable({ rows, canEdit }: { rows: NewsArticleRow[]; canEdit: boolean }) {
  const router = useRouter();
  const { notify, toastNode } = useToast();
  const { ask, confirm: askConfirm, promptNode } = usePrompt();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

  const allIds = useMemo(() => rows.map((r) => r.id), [rows]);
  const allSelected = allIds.length > 0 && allIds.every((id) => selected.has(id));
  const someSelected = selected.size > 0;

  function toggleAll() {
    setSelected(allSelected ? new Set() : new Set(allIds));
  }

  function toggleOne(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function bulk(action: "publish" | "reject" | "archive", confirmMsg: string, needReason?: string) {
    if (!selected.size) return;
    const confirmed = await askConfirm({
      title: action === "reject" ? "Reject articles" : action === "publish" ? "Publish articles" : "Archive articles",
      message: confirmMsg.replace("{n}", String(selected.size)),
      tone: action === "reject" || action === "archive" ? "danger" : "primary",
      confirmLabel: action === "reject" ? "Reject" : action === "publish" ? "Publish" : "Archive",
    });
    if (!confirmed) return;
    let reason: string | undefined;
    if (needReason) {
      const r = await ask({
        title: "Reject articles",
        message: needReason,
        placeholder: "Add a short note for the record…",
        multiline: true,
        tone: "danger",
        confirmLabel: "Reject",
      });
      if (!r) return;
      reason = r;
    }
    setBusy(true);
    let done = 0;
    let fail = 0;
    try {
      for (const id of selected) {
        try {
          await call("PATCH", `/api/v1/admin/stories/${id}`, {
            action,
            ...(reason ? { reason } : {}),
          });
          done += 1;
        } catch {
          fail += 1;
        }
      }
      notify(fail ? `${done} updated, ${fail} failed` : `${done} article${done === 1 ? "" : "s"} updated ✓`, fail > 0);
      setSelected(new Set());
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function bulkHardDelete() {
    const targets = rows.filter(
      (r) => selected.has(r.id) && !r.legalHold && (r.status === "DRAFT" || r.status === "ARCHIVED")
    );
    if (!targets.length) {
      notify("Select draft or archived articles to delete permanently (publish/review must be archived first)", true);
      return;
    }
    {
      const ok = await askConfirm({
        title: "Delete permanently",
        message: `Permanently delete ${targets.length} draft/archived article(s)? This cannot be undone.`,
        tone: "danger",
        confirmLabel: "Delete",
      });
      if (!ok) return;
    }
    setBusy(true);
    let ok = 0;
    let fail = 0;
    try {
      for (const row of targets) {
        try {
          await call("DELETE", `/api/v1/admin/stories/${row.id}?hard=1`);
          ok += 1;
        } catch {
          fail += 1;
        }
      }
      notify(fail ? `${ok} deleted, ${fail} failed` : `${ok} article${ok === 1 ? "" : "s"} deleted ✓`, fail > 0);
      setSelected(new Set());
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {promptNode}
      {toastNode}
      {canEdit && someSelected && (
        <div className="toolbar" style={{ borderBottom: "1px solid var(--line-soft)", padding: "10px 16px", gap: 8, flexWrap: "wrap" }}>
          <span style={{ fontSize: 13.5, fontWeight: 600 }}>{selected.size} selected</span>
          <button className="btn sm success" disabled={busy} onClick={() => bulk("publish", "Publish {n} selected news article(s)?")}>
            Publish
          </button>
          <button
            className="btn sm danger"
            disabled={busy}
            onClick={() => bulk("reject", "Reject {n} selected news article(s)?", "Reason for rejecting these articles?")}
          >
            Reject
          </button>
          <button
            className="btn sm"
            disabled={busy}
            onClick={() => bulk("archive", "Archive {n} selected news article(s)? They will disappear from the app.")}
          >
            Archive
          </button>
          <button className="btn sm danger" disabled={busy} onClick={() => void bulkHardDelete()}>
            Delete permanently
          </button>
          <button className="btn sm" disabled={busy} onClick={() => setSelected(new Set())}>
            Clear
          </button>
        </div>
      )}

      <div className="table-wrap">
        <table className="tbl">
          <thead>
            <tr>
              <th style={{ width: 44 }}>
                <input
                  type="checkbox"
                  aria-label="Select all news articles on this page"
                  checked={allSelected}
                  disabled={!canEdit || rows.length === 0}
                  onChange={toggleAll}
                />
              </th>
              <th>Article</th>
              <th>Status</th>
              <th>Author</th>
              <th>Lang</th>
              <th>Location</th>
              <th className="num">Views</th>
              <th className="num">Likes</th>
              <th className="num">Dislikes</th>
              <th className="num">Comments</th>
              <th className="num">Shares</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((s) => (
              <tr key={s.id} className={selected.has(s.id) ? "is-selected" : undefined}>
                <td>
                  <input
                    type="checkbox"
                    aria-label={`Select ${s.headline}`}
                    checked={selected.has(s.id)}
                    disabled={!canEdit}
                    onChange={() => toggleOne(s.id)}
                  />
                </td>
                <td style={{ maxWidth: 380 }}>
                  <div className="cell-thumb">
                    <span className="thumb" style={s.heroUrl ? { backgroundImage: `url("${s.heroUrl}")` } : { backgroundColor: s.tint }} />
                    <span style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
                      <Link href={`/admin/posts/${s.id}`} className="cell-title clip">
                        {s.headline}
                      </Link>
                      <span className="cell-sub">
                        {s.category} · {s.subLine}
                        {s.breaking && (
                          <>
                            {" "}
                            <Badge tone="solid-red">Breaking</Badge>
                          </>
                        )}
                        {s.legalHold && (
                          <>
                            {" "}
                            <Badge tone="error">Legal hold</Badge>
                          </>
                        )}
                      </span>
                    </span>
                  </div>
                </td>
                <td>
                  <Badge>{s.status}</Badge>
                </td>
                <td>{s.author}</td>
                <td>{s.langs}</td>
                <td>{s.location}</td>
                <td className="num">{fmtCompact(s.viewCount)}</td>
                <td className="num">{fmtCompact(s.likeCount)}</td>
                <td className="num">{fmtCompact(s.dislikeCount)}</td>
                <td className="num">{fmtCompact(s.commentCount)}</td>
                <td className="num">{fmtCompact(s.shareCount)}</td>
                <td>
                  <div className="row-actions">
                    <Link href={`/admin/posts/${s.id}`} className="btn sm">
                      {canEdit ? "Edit" : "View"}
                    </Link>
                    {canEdit && s.status === "IN_REVIEW" && (
                      <>
                        <ActionButton label="Approve" tone="success" url={`/api/v1/admin/stories/${s.id}`} body={{ action: "publish" }} />
                        <ActionButton
                          label="Reject"
                          tone="danger"
                          promptReason="Reason for rejecting this article?"
                          url={`/api/v1/admin/stories/${s.id}`}
                          body={{ action: "reject" }}
                        />
                      </>
                    )}
                    {canEdit && s.status !== "ARCHIVED" && s.status !== "IN_REVIEW" && !s.legalHold && (
                      <ActionButton
                        label="Archive"
                        confirm="Archive this news article? It will disappear from the app."
                        url={`/api/v1/admin/stories/${s.id}`}
                        body={{ action: "archive" }}
                      />
                    )}
                    {canEdit && !s.legalHold && (s.status === "DRAFT" || s.status === "ARCHIVED") && (
                      <ActionButton
                        label="Delete"
                        method="DELETE"
                        tone="danger"
                        confirm="Permanently delete this news article? This cannot be undone."
                        url={`/api/v1/admin/stories/${s.id}?hard=1`}
                      />
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <EmptyState title="No news articles match these filters" hint="Try another tab or clear the search." />}
      </div>
    </>
  );
}
