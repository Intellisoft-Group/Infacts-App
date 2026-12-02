"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { call, useToast } from "./client";

export type SessionRow = {
  id: string;
  label: string;
  started: string;
  expires: string;
  current?: boolean;
};

/** AdminAccount · Active admin console sessions (max 3 devices). */
export default function SessionsCard({
  sessions,
  maxSessions = 3,
}: {
  sessions: SessionRow[];
  maxSessions?: number;
}) {
  const router = useRouter();
  const { notify, toastNode } = useToast();
  const [rows, setRows] = useState(sessions);

  async function revoke(id?: string) {
    try {
      await call("POST", "/api/v1/admin/me/sessions", id ? { id } : {});
      setRows((r) => (id ? r.filter((x) => x.id !== id) : r.filter((x) => x.current)));
      notify(id ? "Session signed out" : "Signed out other devices");
      router.refresh();
    } catch (e) {
      notify((e as Error).message, true);
    }
  }

  const others = rows.filter((s) => !s.current);

  return (
    <section className="card acct-card">
      <div className="acct-card-head">
        <h2>Active sessions</h2>
        <span className="acct-hint">
          {rows.length}/{maxSessions} devices
        </span>
      </div>
      <p className="acct-hint" style={{ margin: 0 }}>
        Staff accounts can use the admin panel on up to {maxSessions} devices at once. A new sign-in drops the oldest session.
      </p>
      {rows.map((s) => (
        <div className="acct-row" key={s.id}>
          <span style={{ display: "flex", flexDirection: "column" }}>
            <b>
              {s.label}
              {s.current ? " · this device" : ""}
            </b>
            <span className="cell-sub">
              Signed in {s.started} · valid to {s.expires}
            </span>
          </span>
          {s.current ? (
            <span style={{ fontSize: 12, color: "var(--success-fg)", fontWeight: 700 }}>This device</span>
          ) : (
            <button className="btn xs" style={{ color: "var(--brand-deep)" }} onClick={() => revoke(s.id)}>
              Sign out
            </button>
          )}
        </div>
      ))}
      {rows.length === 0 && <span className="cell-sub">No active sessions.</span>}
      <button className="btn" disabled={others.length === 0} onClick={() => revoke()} style={{ fontWeight: 700 }}>
        Sign out other devices
      </button>
      {toastNode}
    </section>
  );
}
