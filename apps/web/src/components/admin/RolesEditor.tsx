"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AREA_INFO } from "@/lib/admin-areas";
import { call, usePrompt, useToast } from "./client";
import { PageHeader } from "./ui";

export type RoleRow = {
  id: string;
  name: string;
  description: string | null;
  staffCount: number;
  permissions: Record<string, string>;
};

type Lvl = "NONE" | "VIEW" | "EDIT" | "FULL";
const LEVELS: { v: Lvl; t: string }[] = [
  { v: "NONE", t: "None" },
  { v: "VIEW", t: "View" },
  { v: "EDIT", t: "Edit" },
  { v: "FULL", t: "Full" },
];

const GROUPS: [string, string[]][] = [
  ["LEADERSHIP", ["Super Admin", "Editor-in-Chief", "Managing Editor"]],
  ["EDITORIAL DESK", ["Desk Editor", "Night Desk", "Copy Editor", "Headline Editor"]],
  ["NEWSGATHERING", ["Reporter Staff", "Field Producer"]],
  ["STANDARDS & SAFETY", ["Fact Checker", "Corrections Desk", "Community Manager"]],
  ["AUDIENCE & DISTRIBUTION", ["Audience Editor"]],
  ["REVENUE", ["Ads Manager", "Ad Ops"]],
  ["FINANCE & PEOPLE", ["Finance", "HR Admin"]],
  ["DATA & VIEW", ["Analyst", "Data Export", "Viewer"]],
];
const DISTRICT_GROUPS = ["District Desk", "District Reporter", "District Viewer", "Stringer Coordinator", "Local Ads"];

function groupRoles(roles: RoleRow[]) {
  const used = new Set<string>();
  const out: { title: string; roles: RoleRow[] }[] = [];
  for (const [title, names] of GROUPS) {
    const list = names.map((n) => roles.find((r) => r.name === n)).filter((r): r is RoleRow => !!r);
    list.forEach((r) => used.add(r.id));
    if (list.length) out.push({ title, roles: list });
  }
  for (const g of DISTRICT_GROUPS) {
    const list = roles.filter((r) => r.name.startsWith(g + " — "));
    list.forEach((r) => used.add(r.id));
    if (list.length) out.push({ title: g.toUpperCase(), roles: list });
  }
  const rest = roles.filter((r) => !used.has(r.id));
  if (rest.length) out.push({ title: "CUSTOM ROLES", roles: rest });
  return out;
}

function scopeOf(name: string) {
  const m = name.match(/ — (.+)$/);
  if (m) return `${m[1]} district`;
  if (["Super Admin", "Editor-in-Chief", "Managing Editor", "Finance", "Ads Manager", "Ad Ops"].includes(name)) return "All editions";
  return "Assigned desk";
}

export default function RolesEditor({ roles, areas, canEdit, initialRole }: { roles: RoleRow[]; areas: string[]; canEdit: boolean; initialRole?: string }) {
  const router = useRouter();
  const { notify, toastNode } = useToast();
  const { ask, confirm: askConfirm, promptNode } = usePrompt();
  const [state, setState] = useState<Record<string, Record<string, string>>>(() => Object.fromEntries(roles.map((r) => [r.id, { ...r.permissions }])));
  const [dirty, setDirty] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState<string | null>(null);
  const groups = useMemo(() => groupRoles(roles), [roles]);
  const [selId, setSelId] = useState<string>(() => roles.find((r) => r.name === initialRole)?.id ?? roles.find((r) => r.name === "Desk Editor")?.id ?? roles[0]?.id ?? "");

  const sel = roles.find((r) => r.id === selId) ?? roles[0];
  const groupOf = groups.find((g) => g.roles.some((r) => r.id === sel?.id))?.title ?? "";
  const locked = !canEdit || sel?.name === "Super Admin";
  const perms = (sel && state[sel.id]) || {};
  const visible = areas.filter((a) => (perms[a] ?? "NONE") !== "NONE").length;

  function set(roleId: string, area: string, level: string) {
    setState((p) => ({ ...p, [roleId]: { ...p[roleId], [area]: level } }));
    setDirty((d) => new Set(d).add(roleId));
  }

  async function save(roleId: string) {
    setSaving(roleId);
    try {
      await call("PUT", `/api/v1/admin/roles/${roleId}`, { permissions: state[roleId] });
      setDirty((d) => {
        const n = new Set(d);
        n.delete(roleId);
        return n;
      });
      notify("Permissions saved");
      router.refresh();
    } catch (e) {
      notify((e as Error).message, true);
    } finally {
      setSaving(null);
    }
  }

  async function duplicate() {
    if (!sel) return;
    const name = await ask({
      title: "Create custom role",
      message: "Name for the custom role",
      defaultValue: `${sel.name} (custom)`,
      placeholder: "Role name",
      confirmLabel: "Create role",
    });
    if (!name) return;
    try {
      const r = await call<{ id: string }>("POST", "/api/v1/admin/roles", { name, description: `Copy of ${sel.name}` });
      await call("PUT", `/api/v1/admin/roles/${r.id}`, { permissions: state[sel.id] });
      notify("Custom role created");
      router.refresh();
    } catch (e) {
      notify((e as Error).message, true);
    }
  }

  async function del() {
    if (!sel) return;
    const ok = await askConfirm({
      title: "Delete role",
      message: `Delete role “${sel.name}”?`,
      tone: "danger",
      confirmLabel: "Delete",
    });
    if (!ok) return;
    try {
      await call("DELETE", `/api/v1/admin/roles/${sel.id}`);
      notify("Role deleted");
      setSelId(roles.find((r) => r.id !== sel.id)?.id ?? "");
      router.refresh();
    } catch (e) {
      notify((e as Error).message, true);
    }
  }

  if (!sel) return <div className="card empty">No roles yet.</div>;

  return (
    <>
      <PageHeader
        title="Roles & permissions"
        subtitle={`${roles.length} roles · ${areas.length} areas`}
      >
        <Link href={`/admin/access-views?role=${encodeURIComponent(sel.name)}`} className="btn">
          View dashboard as this role
        </Link>
        {canEdit && (
          <button className="btn dark" onClick={duplicate}>
            Duplicate as custom role
          </button>
        )}
      </PageHeader>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 20, alignItems: "flex-start" }}>
        <section
          className="card"
          style={{ flex: "1 1 280px", maxWidth: 330, minWidth: 0, padding: 8, display: "flex", flexDirection: "column", maxHeight: "calc(100vh - 140px)", overflowY: "auto", position: "sticky", top: 16 }}
        >
          {groups.map((g) => (
            <div key={g.title} style={{ display: "contents" }}>
              <span style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: "0.08em", color: "var(--grey-600)", padding: "12px 10px 4px" }}>
                {g.title} · {g.roles.length}
              </span>
              {g.roles.map((r) => {
                const on = r.id === sel.id;
                return (
                  <button
                    key={r.id}
                    onClick={() => setSelId(r.id)}
                    style={{
                      minHeight: 36,
                      border: 0,
                      borderRadius: 8,
                      background: on ? "var(--ink)" : "transparent",
                      color: on ? "#fff" : "var(--ink)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                      padding: "0 10px",
                      font: "600 13px var(--font-inter), sans-serif",
                      textAlign: "left",
                      cursor: "pointer",
                    }}
                  >
                    <span>
                      {r.name}
                      {dirty.has(r.id) && " •"}
                    </span>
                    <span style={{ fontSize: 12, fontWeight: 500, opacity: 0.75 }}>{r.staffCount}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </section>

        <section style={{ flex: "3 1 480px", minWidth: 0, display: "flex", flexDirection: "column", gap: 14 }}>
          <div className="card card-pad" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.08em", color: "var(--grey-600)" }}>{groupOf}</span>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <h2 className="display" style={{ margin: 0, fontSize: 22, fontWeight: 700, letterSpacing: "-0.01em" }}>
                {sel.name}
              </h2>
              <span style={{ fontSize: 12.5, fontWeight: 600, background: "var(--chip)", borderRadius: 8, padding: "5px 10px" }}>{sel.staffCount} people</span>
            </div>
            <span style={{ fontSize: 14, lineHeight: 1.5, color: "var(--slate)" }}>{sel.description ?? "Custom role"}</span>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", fontSize: 12.5, fontWeight: 600 }}>
              <span style={{ background: "var(--info-bg)", color: "var(--info)", borderRadius: 8, padding: "5px 10px" }}>Scope: {scopeOf(sel.name)}</span>
              {sel.name === "Super Admin" && <span style={{ background: "var(--warning-bg)", color: "var(--warning)", borderRadius: 8, padding: "5px 10px" }}>Locked — always full access</span>}
              <span style={{ background: "var(--chip)", color: "var(--slate)", borderRadius: 8, padding: "5px 10px" }}>
                Sees {visible} of {areas.length} areas
              </span>
            </div>
            {canEdit && sel.name !== "Super Admin" && (
              <div className="actions" style={{ marginTop: 4 }}>
                <button className="btn primary sm" disabled={!dirty.has(sel.id) || saving === sel.id} onClick={() => save(sel.id)}>
                  {saving === sel.id ? "Saving…" : dirty.has(sel.id) ? "Save permissions" : "Saved"}
                </button>
                {sel.staffCount === 0 && (
                  <button className="btn danger sm" onClick={del}>
                    Delete role
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="card" style={{ overflowX: "auto" }}>
            <div role="table" style={{ width: "100%", minWidth: 620, fontSize: 13.5, display: "flex", flexDirection: "column" }}>
              <div role="row" style={{ color: "var(--grey-600)", fontSize: 12, background: "var(--head-bg)", display: "grid", gridTemplateColumns: "minmax(220px, 1fr) auto", alignItems: "center", borderRadius: "14px 14px 0 0" }}>
                <div role="columnheader" style={{ padding: "12px 18px", fontWeight: 600 }}>
                  Dashboard area
                </div>
                <div role="columnheader" style={{ padding: "12px 18px", fontWeight: 600 }}>
                  Access
                </div>
              </div>
              {areas.map((a) => {
                const lv = (perms[a] ?? "NONE") as Lvl;
                const [label, help] = (AREA_INFO as Record<string, [string, string]>)[a] ?? [a, ""];
                return (
                  <div key={a} role="row" style={{ borderTop: "1px solid var(--line-soft)", opacity: lv === "NONE" ? 0.55 : 1, display: "grid", gridTemplateColumns: "minmax(220px, 1fr) auto", alignItems: "center" }}>
                    <div role="cell" style={{ minWidth: 0, padding: "8px 18px", display: "flex", flexDirection: "column" }}>
                      <span style={{ fontWeight: 600 }}>{label}</span>
                      <span className="cell-sub">{help}</span>
                    </div>
                    <div role="cell" style={{ padding: "6px 18px" }}>
                      <span className="lvl" role="radiogroup" aria-label={`${label} access`}>
                        {LEVELS.map((l) => (
                          <button
                            key={l.v}
                            type="button"
                            role="radio"
                            aria-checked={lv === l.v}
                            disabled={locked}
                            className={lv === l.v ? `on-${l.v.toLowerCase()}` : ""}
                            style={{ cursor: locked ? "default" : "pointer" }}
                            onClick={() => set(sel.id, a, l.v)}
                          >
                            {l.t}
                          </button>
                        ))}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </div>
      {promptNode}
      {toastNode}
    </>
  );
}

