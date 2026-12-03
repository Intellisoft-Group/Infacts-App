"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { call, Modal, usePrompt, useToast } from "./client";
import { Badge, fmtDate } from "./ui";

export type StaffRow = {
  id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  roleId: string;
  roleName: string;
  active: boolean;
  districtScope: string | null;
  districtScopeLabel?: string | null;
  isSelf: boolean;
  lastActive?: string | null;
};

export default function StaffManager({
  rows,
  roles,
  districts,
  canEdit,
}: {
  rows: StaffRow[];
  roles: { id: string; name: string }[];
  districts: { id: string; name: string }[];
  canEdit: boolean;
}) {
  const router = useRouter();
  const { notify, toastNode } = useToast();
  const { ask, promptNode } = usePrompt();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: "", email: "", phone: "", password: "", roleId: roles[0]?.id ?? "", districtScope: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function patch(id: string, body: Record<string, unknown>, ok: string) {
    try {
      await call("PATCH", `/api/v1/admin/staff/${id}`, body);
      notify(ok);
      router.refresh();
    } catch (e) {
      notify((e as Error).message, true);
    }
  }

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      await call("POST", "/api/v1/admin/staff", form);
      setOpen(false);
      setForm({ ...form, name: "", email: "", phone: "", password: "", districtScope: "" });
      notify("Staff account created");
      router.refresh();
    } catch (e2) {
      setErr((e2 as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card">
      <div className="toolbar">
        <span className="muted small">{rows.length} staff accounts</span>
        <div className="spacer" />
        {canEdit && (
          <button className="btn primary" onClick={() => setOpen(true)}>
            + Add staff member
          </button>
        )}
      </div>
      <div className="table-wrap">
        <table className="tbl">
          <thead>
            <tr>
              <th>Name</th>
              <th>Role</th>
              <th>Districts</th>
              <th>Last active</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>
                  <span className="cell-title" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                    {r.name ?? "—"} {r.isSelf && <span className="badge info">you</span>}
                  </span>
                  <span className="cell-sub">{r.email ?? r.phone ?? "—"}</span>
                </td>
                <td>
                  {canEdit ? (
                    <select
                      className="select"
                      style={{ height: 30, width: 180 }}
                      value={r.roleId}
                      onChange={(e) => patch(r.id, { roleId: e.target.value }, "Role updated")}
                    >
                      {roles.map((ro) => (
                        <option key={ro.id} value={ro.id}>
                          {ro.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    r.roleName
                  )}
                </td>
                <td>{r.districtScopeLabel ?? r.districtScope ?? "All"}</td>
                <td className="small muted">{r.lastActive ? fmtDate(r.lastActive) : "—"}</td>
                <td>
                  <Badge tone={r.active ? "success" : "error"}>{r.active ? "Active" : "Disabled"}</Badge>
                </td>
                <td>
                  {canEdit && (
                    <div className="row-actions">
                      <button
                        className="btn sm"
                        onClick={async () => {
                          const pw = await ask({
                            title: "Reset password",
                            message: "Set a new password for this staff account.",
                            placeholder: "New password",
                            inputType: "password",
                            minLength: 8,
                            confirmLabel: "Set password",
                          });
                          if (pw) patch(r.id, { password: pw }, "Password reset");
                        }}
                      >
                        Reset password
                      </button>
                      {!r.isSelf && (
                        <button
                          className={`btn sm ${r.active ? "danger" : "success"}`}
                          onClick={() => patch(r.id, { active: !r.active }, r.active ? "Disabled" : "Enabled")}
                        >
                          {r.active ? "Disable" : "Enable"}
                        </button>
                      )}
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {open && (
        <Modal title="Add staff member" onClose={() => setOpen(false)}>
          <form onSubmit={create}>
            {err && <div className="alert">{err}</div>}
            <div className="form-grid">
              <div className="field">
                <label className="label">Full name *</label>
                <input className="input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
              <div className="field">
                <label className="label">Work email *</label>
                <input className="input" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              </div>
              <div className="field">
                <label className="label">Phone</label>
                <input className="input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              </div>
              <div className="field">
                <label className="label">Temporary password *</label>
                <input className="input" type="password" minLength={8} required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
              </div>
              <div className="field">
                <label className="label">Role *</label>
                <select className="select" value={form.roleId} onChange={(e) => setForm({ ...form, roleId: e.target.value })}>
                  {roles.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label className="label">District scope</label>
                <select className="select" value={form.districtScope} onChange={(e) => setForm({ ...form, districtScope: e.target.value })}>
                  <option value="">All locations</option>
                  {districts.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="actions" style={{ justifyContent: "flex-end" }}>
              <button type="button" className="btn" onClick={() => setOpen(false)}>
                Cancel
              </button>
              <button className="btn primary" disabled={busy}>
                {busy ? "Creating…" : "Create account"}
              </button>
            </div>
          </form>
        </Modal>
      )}
      {promptNode}
      {toastNode}
    </div>
  );
}
