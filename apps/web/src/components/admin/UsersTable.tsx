"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useState } from "react";
import { call, usePrompt, useToast } from "./client";
import { Badge, EmptyState, Icon, fmtDate, fmtNum } from "./ui";

function fmtRelative(iso: string | null | undefined): string {
  if (!iso) return "—";
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return "—";
  const sec = Math.round((Date.now() - t) / 1000);
  if (sec < 45) return "just now";
  if (sec < 3600) return `${Math.max(1, Math.round(sec / 60))}m ago`;
  if (sec < 86400) return `${Math.max(1, Math.round(sec / 3600))}h ago`;
  if (sec < 86400 * 14) return `${Math.max(1, Math.round(sec / 86400))}d ago`;
  return fmtDate(iso, false);
}

function statusTone(status: string): string {
  if (status === "online") return "success";
  if (status === "active") return "brand";
  if (status === "inactive") return "warning";
  return "";
}

function statusLabel(status: string): string {
  if (status === "online") return "Online";
  if (status === "active") return "Active";
  if (status === "inactive") return "Inactive";
  if (status === "not_installed") return "Not installed";
  return status || "—";
}

export default function UsersTable({
  canEdit,
  readersOnly = false,
}: {
  canEdit: boolean;
  /** When true, only READER accounts (App users page). */
  readersOnly?: boolean;
}) {
  const [items, setItems] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [kind, setKind] = useState(readersOnly ? "READER" : "");
  const [guest, setGuest] = useState("0");
  const [activity, setActivity] = useState("");
  const { notify, toastNode } = useToast();
  const { confirm: askConfirm, alert: askAlert, promptNode } = usePrompt();
  const limit = 30;

  const load = useCallback(async () => {
    const qs = new URLSearchParams({ page: String(page), limit: String(limit), guest });
    if (q) qs.set("q", q);
    const kindFilter = readersOnly ? "READER" : kind;
    if (kindFilter) qs.set("kind", kindFilter);
    if (activity) qs.set("activity", activity);
    try {
      const r = await call<{ items: any[]; total: number }>("GET", `/api/v1/admin/users?${qs}`);
      setItems(r.items);
      setTotal(r.total);
    } catch (e) {
      notify((e as Error).message, true);
    }
  }, [page, q, kind, guest, activity, notify, readersOnly]);

  useEffect(() => {
    const t = setTimeout(load, q ? 250 : 0);
    return () => clearTimeout(t);
  }, [load, q]);

  async function patch(id: string, body: Record<string, unknown>, ok: string) {
    try {
      await call("PATCH", `/api/v1/admin/users/${id}`, body);
      notify(ok);
      load();
    } catch (e) {
      notify((e as Error).message, true);
    }
  }

  async function showPhoneHistory(id: string) {
    try {
      const r = await call<{ item: { phone: string | null; phoneHistory: { oldPhone: string | null; newPhone: string; reason: string; createdAt: string }[] } }>(
        "GET",
        `/api/v1/admin/users/${id}`
      );
      const lines = (r.item.phoneHistory ?? []).map(
        (h) => `${fmtDate(h.createdAt, false)} · ${h.reason} · ${(h.oldPhone ?? "—")} → ${h.newPhone}`
      );
      await askAlert({
        title: "Phone history",
        message: `Current: ${r.item.phone ?? "—"}\n\n${lines.length ? lines.join("\n") : "(none yet)"}`,
      });
    } catch (e) {
      notify((e as Error).message, true);
    }
  }

  const pages = Math.max(1, Math.ceil(total / limit));
  return (
    <div className="card">
      <div className="toolbar">
        <label className="dash-search" style={{ flex: "1 1 260px", maxWidth: 380 }}>
          <Icon name="search" />
          <input
            aria-label="Search users"
            placeholder="Search by name, last 4 digits or user ID"
            value={q}
            onChange={(e) => {
              setPage(1);
              setQ(e.target.value);
            }}
          />
        </label>
        {!readersOnly && (
          <select
            className="select"
            aria-label="Kind"
            value={kind}
            onChange={(e) => {
              setPage(1);
              setKind(e.target.value);
            }}
          >
            <option value="">All kinds</option>
            <option>READER</option>
            <option>CONTRIBUTOR</option>
            <option>STAFF</option>
          </select>
        )}
        <select
          className="select"
          aria-label="Account"
          value={guest}
          onChange={(e) => {
            setPage(1);
            setGuest(e.target.value);
          }}
        >
          <option value="0">Registered</option>
          <option value="1">Guests</option>
          <option value="">All</option>
        </select>
        {readersOnly && (
          <select
            className="select"
            aria-label="App activity"
            value={activity}
            onChange={(e) => {
              setPage(1);
              setActivity(e.target.value);
            }}
          >
            <option value="">All app status</option>
            <option value="online">Online now</option>
            <option value="active">Active (7d)</option>
            <option value="inactive">Inactive</option>
            <option value="not_installed">Not installed</option>
          </select>
        )}
        <div className="spacer" />
        <span className="muted small">{fmtNum(total)} {readersOnly ? "readers" : "users"}</span>
      </div>
      <div className="table-wrap">
        <table className="tbl">
          <thead>
            <tr>
              <th>User</th>
              <th>Gender</th>
              {!readersOnly && <th>Kind</th>}
              <th>Phone</th>
              {readersOnly && (
                <>
                  <th>App</th>
                  <th>Status</th>
                  <th>Last active</th>
                  <th>Platform</th>
                </>
              )}
              <th>Last login</th>
              <th>Language</th>
              <th>Area</th>
              <th className="num">Likes</th>
              <th className="num">Saves</th>
              <th className="num">Read</th>
              <th>Joined</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {items.map((u) => (
              <tr key={u.id}>
                <td>
                  <div className="cell-title">{u.name ?? (u.guest ? "Guest" : "—")}</div>
                  <div className="cell-sub">{u.id}</div>
                </td>
                <td className="small muted">
                  {u.gender === "MALE"
                    ? "Male"
                    : u.gender === "FEMALE"
                      ? "Female"
                      : u.gender === "OTHER"
                        ? "Other"
                        : u.gender === "PREFER_NOT_TO_SAY"
                          ? "Prefer not to say"
                          : "—"}
                </td>
                {!readersOnly && (
                  <td>
                    <Badge tone={u.kind === "STAFF" ? "info" : u.kind === "CONTRIBUTOR" ? "brand" : ""}>{u.kind}</Badge>
                  </td>
                )}
                <td>
                  <div className="cell-title muted">{u.phone ? String(u.phone) : u.email ?? "—"}</div>
                  {u.lastLoginPhone && u.lastLoginPhone !== u.phone && (
                    <div className="cell-sub">Login {String(u.lastLoginPhone)}</div>
                  )}
                </td>
                {readersOnly && (
                  <>
                    <td>
                      <Badge tone={u.appInstalled ? "success" : "warning"}>
                        {u.appInstalled ? "Installed" : "Not installed"}
                      </Badge>
                    </td>
                    <td>
                      <Badge tone={statusTone(u.activityStatus)}>
                        {statusLabel(u.activityStatus)}
                      </Badge>
                    </td>
                    <td className="small muted" title={u.lastSeenAt ? fmtDate(u.lastSeenAt, true) : undefined}>
                      {fmtRelative(u.lastSeenAt)}
                    </td>
                    <td className="small muted">
                      {(u.platforms as string[] | undefined)?.length
                        ? (u.platforms as string[]).join(", ")
                        : "—"}
                    </td>
                  </>
                )}
                <td className="small muted">{u.lastLoginAt ? fmtDate(u.lastLoginAt, false) : "—"}</td>
                <td>{String(u.language ?? "").toUpperCase()}</td>
                <td>{u.location?.name ?? "—"}</td>
                <td className="num">{u._count.likes}</td>
                <td className="num">{u._count.saves}</td>
                <td className="num">{u._count.history}</td>
                <td className="small muted">{fmtDate(u.createdAt, false)}</td>
                <td>
                  <div className="row-actions">
                    <button className="btn sm" type="button" onClick={() => showPhoneHistory(u.id)}>
                      Phones
                    </button>
                    {canEdit && u.kind !== "STAFF" && (
                      <>
                        <button
                          className="btn sm danger"
                          onClick={async () => {
                            const ok = await askConfirm({
                              title: "Delete user",
                              message: "Delete this user and their activity?",
                              tone: "danger",
                              confirmLabel: "Delete",
                            });
                            if (!ok) return;
                            try {
                              await call("DELETE", `/api/v1/admin/users/${u.id}`);
                              notify("User deleted");
                              load();
                            } catch (e) {
                              notify((e as Error).message, true);
                            }
                          }}
                        >
                          Delete
                        </button>
                        {u.kind === "CONTRIBUTOR" && (
                          <button className="btn sm" onClick={() => patch(u.id, { kind: "READER" }, "Demoted to reader")}>
                            Make reader
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {items.length === 0 && <EmptyState title="No users match" />}
      </div>
      {pages > 1 && (
        <div className="pager">
          <span>
            Page {page} of {pages}
          </span>
          <div className="actions">
            <button className="btn sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
              ← Prev
            </button>
            <button className="btn sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>
              Next →
            </button>
          </div>
        </div>
      )}
      {promptNode}
      {toastNode}
    </div>
  );
}
