"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { call, usePrompt, useToast } from "./client";
import { Badge, EmptyState, fmtDate } from "./ui";

export type KeyRow = { id: string; name: string; prefix: string; active: boolean; lastUsedAt: string | null; createdAt: string };

export default function ApiKeysManager({ keys, canEdit }: { keys: KeyRow[]; canEdit: boolean }) {
  const router = useRouter();
  const { notify, toastNode } = useToast();
  const { confirm: askConfirm, promptNode } = usePrompt();
  const [name, setName] = useState("");
  const [fresh, setFresh] = useState<string | null>(null);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    try {
      const r = await call<{ key: string }>("POST", "/api/v1/admin/api-keys", { name });
      setFresh(r.key);
      setName("");
      router.refresh();
    } catch (e2) {
      notify((e2 as Error).message, true);
    }
  }

  return (
    <div className="card">
      <div className="card-head">
        <h2>API partners</h2>
        <span className="aside">Keys are shown once, on creation</span>
      </div>
      {fresh && (
        <div className="alert ok" style={{ margin: "0 20px 12px" }}>
          Copy this key now — it will not be shown again:
          <div style={{ fontFamily: "monospace", marginTop: 6, wordBreak: "break-all" }}>{fresh}</div>
        </div>
      )}
      {canEdit && (
        <form className="toolbar" onSubmit={create}>
          <input className="input" placeholder="Key name (e.g. Partner feed)" value={name} onChange={(e) => setName(e.target.value)} required />
          <button className="btn primary">+ New partner key</button>
        </form>
      )}
      <div className="table-wrap">
      <table className="tbl">
        <thead>
          <tr>
            <th>Name</th>
            <th>Prefix</th>
            <th>Status</th>
            <th>Last used</th>
            <th>Created</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {keys.map((k) => (
            <tr key={k.id}>
              <td>
                <span className="cell-title">{k.name}</span>
              </td>
              <td>
                <code>{k.prefix}…</code>
              </td>
              <td>
                <Badge tone={k.active ? "success" : "error"}>{k.active ? "Active" : "Revoked"}</Badge>
              </td>
              <td className="small muted">{fmtDate(k.lastUsedAt)}</td>
              <td className="small muted">{fmtDate(k.createdAt)}</td>
              <td>
                {canEdit && (
                  <div className="row-actions">
                    <button
                      className="btn sm"
                      onClick={async () => {
                        await call("PATCH", `/api/v1/admin/api-keys/${k.id}`, { active: !k.active });
                        router.refresh();
                      }}
                    >
                      {k.active ? "Revoke" : "Restore"}
                    </button>
                    <button
                      className="btn sm danger"
                      onClick={async () => {
                        const ok = await askConfirm({
                          title: "Delete API key",
                          message: "Delete this key?",
                          tone: "danger",
                          confirmLabel: "Delete",
                        });
                        if (!ok) return;
                        await call("DELETE", `/api/v1/admin/api-keys/${k.id}`);
                        router.refresh();
                      }}
                    >
                      Delete
                    </button>
                  </div>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {keys.length === 0 && <EmptyState title="No partner keys yet" />}
      </div>
      {promptNode}
      {toastNode}
    </div>
  );
}
