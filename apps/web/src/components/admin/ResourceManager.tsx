"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { levelLabel } from "@/lib/location-labels";
import { publicMediaUrl } from "@/lib/media-url";
import { adminApi, call, Modal, usePrompt, useToast } from "./client";
import { Badge, fmtDate, fmtInr, fmtNum } from "./ui";

type Col = {
  key: string;
  label: string;
  type?: "text" | "date" | "badge" | "bool" | "inr" | "num" | "clip" | "link" | "strong" | "muted" | "chip" | "live" | "fresh";
  /** custom cell renderer (design-specific cells) */
  render?: (row: any) => React.ReactNode;
};
type Opt = { value: string; label: string };
export type Fld = {
  key: string;
  label: string;
  type?: "text" | "textarea" | "number" | "select" | "checkbox" | "datetime" | "json" | "url";
  options?: Opt[];
  optionsFrom?: {
    resource: string;
    labelKey: string;
    valueKey?: string;
    filter?: Record<string, string>;
    /** Reload options when this form field changes; merge filterMap[value] into the query. */
    dependsOn?: string;
    filterMap?: Record<string, Record<string, string> | null>;
    /** Extra text after the label, e.g. level chip. */
    labelExtraKey?: string;
  };
  /** Hide field unless sibling state matches. */
  showWhen?: { key: string; in?: string[]; notIn?: string[] };
  required?: boolean;
  help?: string;
  placeholder?: string;
  full?: boolean;
  createOnly?: boolean;
  default?: unknown;
  emptyLabel?: string;
};

function fieldVisible(f: Fld, state: Record<string, any>) {
  if (!f.showWhen) return true;
  const v = String(state[f.showWhen.key] ?? "");
  if (f.showWhen.in && !f.showWhen.in.includes(v)) return false;
  if (f.showWhen.notIn && f.showWhen.notIn.includes(v)) return false;
  return true;
}
type RowAct = {
  label: string;
  body: Record<string, unknown>;
  confirm?: string;
  tone?: "danger" | "primary" | "success";
  when?: { key: string; in: unknown[] };
  /** Return a message to block the action (shown as toast). */
  guard?: (row: any) => string | null;
};
type FilterDef = { key: string; label: string; options: Opt[] };

function getPath(obj: any, path: string) {
  return path.split(".").reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

function toLocalInput(v: unknown) {
  if (!v) return "";
  const d = new Date(String(v));
  if (Number.isNaN(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

function useOptions(fields: Fld[], state: Record<string, any>) {
  const [opts, setOpts] = useState<Record<string, Opt[] | null>>({});
  const depKeys = fields
    .filter((f) => f.optionsFrom?.dependsOn)
    .map((f) => `${f.key}:${state[f.optionsFrom!.dependsOn!]}`)
    .join("|");

  useEffect(() => {
    let alive = true;
    (async () => {
      for (const f of fields.filter((x) => x.optionsFrom)) {
        const o = f.optionsFrom!;
        let filter: Record<string, string> = { ...(o.filter ?? {}) };
        if (o.dependsOn && o.filterMap) {
          const mapped = o.filterMap[String(state[o.dependsOn] ?? "")];
          if (mapped == null) {
            if (alive) setOpts((p) => ({ ...p, [f.key]: [] }));
            continue;
          }
          filter = { ...filter, ...mapped };
        }
        const qs = new URLSearchParams({ limit: "300", ...filter });
        try {
          const r = await call<{ items: any[] }>("GET", `${adminApi("r/" + o.resource)}?${qs}`);
          if (!alive) return;
          setOpts((p) => ({
            ...p,
            [f.key]: r.items.map((i) => {
              const base = String(getPath(i, o.labelKey) ?? i.id);
              const extra = o.labelExtraKey ? getPath(i, o.labelExtraKey) : null;
              const extraLabel =
                extra == null
                  ? null
                  : o.labelExtraKey === "level"
                    ? levelLabel(String(extra))
                    : String(extra).toLowerCase();
              return {
                value: i[o.valueKey ?? "id"],
                label: extraLabel ? `${base} (${extraLabel})` : base,
              };
            }),
          }));
        } catch {
          if (alive) setOpts((p) => ({ ...p, [f.key]: null }));
        }
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [depKeys]);
  return opts;
}

export function ResourceForm({
  resource,
  fields,
  row,
  onDone,
  onCancel,
  submitLabel,
  endpoint,
}: {
  resource: string;
  fields: Fld[];
  row?: any;
  onDone: (item: any) => void;
  onCancel?: () => void;
  submitLabel?: string;
  endpoint?: string;
}) {
  const editing = !!row?.id;
  const baseFields = fields.filter((f) => !(editing && f.createOnly));
  const [state, setState] = useState<Record<string, any>>(() => {
    const s: Record<string, any> = {};
    for (const f of baseFields) {
      const raw = editing ? row[f.key] : f.default;
      if (f.type === "checkbox") s[f.key] = !!raw;
      else if (f.type === "datetime") s[f.key] = toLocalInput(raw);
      else if (f.type === "json") s[f.key] = raw == null ? "" : typeof raw === "string" ? raw : JSON.stringify(raw, null, 2);
      else s[f.key] = raw ?? "";
    }
    return s;
  });
  const visible = baseFields.filter((f) => fieldVisible(f, state));
  const opts = useOptions(baseFields, state);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  function setField(key: string, v: any) {
    setState((s) => {
      const next = { ...s, [key]: v };
      // Clear dependent selects when their driver changes (e.g. level → parentId).
      for (const f of baseFields) {
        if (f.optionsFrom?.dependsOn === key) next[f.key] = "";
      }
      return next;
    });
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      const body: Record<string, any> = {};
      for (const f of baseFields) {
        if (!fieldVisible(f, state)) {
          // Hidden parent (STATE) must clear parentId.
          if (f.key === "parentId") body[f.key] = "";
          continue;
        }
        const v = state[f.key];
        body[f.key] = f.type === "datetime" ? (v ? new Date(v).toISOString() : "") : v;
      }
      const base = endpoint ?? adminApi("r/" + resource);
      const r = editing
        ? await call<{ item: any }>("PATCH", `${base}/${row.id}`, body)
        : await call<{ item: any }>("POST", base, body);
      onDone(r.item);
    } catch (e2) {
      setErr((e2 as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit}>
      {err && <div className="alert">{err}</div>}
      <div className="form-grid">
        {visible.map((f) => {
          const val = state[f.key];
          const dyn = f.optionsFrom ? opts[f.key] : undefined;
          const options = f.options ?? dyn ?? [];
          const fullRow = f.full || f.type === "textarea" || f.type === "json";
          const needParent = f.key === "parentId" && !!state.level && state.level !== "STATE";
          return (
            <div className={`field${fullRow ? " full" : ""}`} key={f.key}>
              {f.type !== "checkbox" && (
                <label className="label">
                  {f.label}
                  {f.required || needParent ? " *" : ""}
                </label>
              )}
              {f.type === "textarea" || f.type === "json" ? (
                <textarea
                  className="textarea"
                  value={val}
                  required={f.required}
                  placeholder={f.placeholder}
                  style={f.type === "json" ? { fontFamily: "monospace", fontSize: 12 } : undefined}
                  onChange={(e) => setField(f.key, e.target.value)}
                />
              ) : f.type === "select" || f.optionsFrom ? (
                <select
                  className="select"
                  value={val}
                  required={f.required || needParent}
                  onChange={(e) => setField(f.key, e.target.value)}
                >
                  {!f.required && !needParent && <option value="">{f.emptyLabel ?? "— none —"}</option>}
                  {(f.required || needParent) && !val && <option value="">Select…</option>}
                  {options.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              ) : f.type === "checkbox" ? (
                <label className="checkbox">
                  <input type="checkbox" checked={!!val} onChange={(e) => setField(f.key, e.target.checked)} />
                  <span className="strong">{f.label}</span>
                </label>
              ) : (
                <input
                  className="input"
                  type={f.type === "number" ? "number" : f.type === "datetime" ? "datetime-local" : f.type === "url" ? "url" : "text"}
                  step={f.type === "number" ? "any" : undefined}
                  value={val}
                  required={f.required}
                  placeholder={f.placeholder}
                  onChange={(e) => setField(f.key, e.target.value)}
                />
              )}
              {f.help && <div className="help">{f.help}</div>}
            </div>
          );
        })}
      </div>
      <div className="actions" style={{ justifyContent: "flex-end", marginTop: 6 }}>
        {onCancel && (
          <button type="button" className="btn" onClick={onCancel}>
            Cancel
          </button>
        )}
        <button className="btn primary" disabled={busy}>
          {busy ? "Saving…" : submitLabel ?? (editing ? "Save changes" : "Create")}
        </button>
      </div>
    </form>
  );
}

function Cell({ col, row }: { col: Col; row: any }) {
  const v = getPath(row, col.key);
  if (col.render) return <>{col.render(row)}</>;
  switch (col.type) {
    case "strong":
      return <span className="cell-title">{v === null || v === undefined || v === "" ? "—" : String(v)}</span>;
    case "muted":
      return <span className="muted">{v === null || v === undefined || v === "" ? "—" : String(v)}</span>;
    case "chip":
      return v ? <span className="badge chip-cat">{String(v)}</span> : <>—</>;
    case "date":
      return <>{fmtDate(v)}</>;
    case "badge":
      return v ? <Badge>{String(v)}</Badge> : <>—</>;
    case "bool":
      return <span className={`badge ${v ? "success" : ""}`}>{v ? "Yes" : "No"}</span>;
    case "inr":
      return <>{fmtInr(v)}</>;
    case "num":
      return <>{fmtNum(v)}</>;
    case "clip":
      return <div className="clip" title={String(v ?? "")}>{v ?? "—"}</div>;
    case "link": {
      const href = typeof v === "string" ? publicMediaUrl(v) || v : "";
      const label = href ? href.replace(/^https?:\/\//, "") : "";
      return href ? (
        <a href={href} target="_blank" rel="noreferrer" className="clip" style={{ color: "var(--info)", display: "block" }} title={href}>
          {label}
        </a>
      ) : (
        <>—</>
      );
    }
    default:
      return <>{v === null || v === undefined || v === "" ? "—" : String(v)}</>;
  }
}

export default function ResourceManager({
  resource,
  title,
  columns,
  fields,
  rowActions = [],
  filters = [],
  canEdit,
  canCreate = true,
  canDelete = true,
  searchable = true,
  createLabel = "New",
  emptyText = "Nothing here yet",
  emptyHint,
  emptyDefaults,
  limit = 25,
  createHref,
  plain,
  initialFilters,
  hideCreate,
  aside,
  renderEdit,
  editHref,
}: {
  resource: string;
  title?: string;
  /** small grey text on the right of the card title (e.g. "Higher priority fills first") */
  aside?: string;
  initialFilters?: Record<string, string>;
  hideCreate?: boolean;
  columns: Col[];
  fields: Fld[];
  rowActions?: RowAct[];
  filters?: FilterDef[];
  canEdit: boolean;
  canCreate?: boolean;
  canDelete?: boolean;
  searchable?: boolean;
  createLabel?: string;
  emptyText?: string;
  /** Extra guidance under the empty title when the list has no rows and no filters. */
  emptyHint?: string;
  /** Field defaults applied when creating from a fully empty list (e.g. level: STATE). */
  emptyDefaults?: Record<string, unknown>;
  limit?: number;
  createHref?: string;
  plain?: boolean;
  /** Custom edit modal body (format-aware campaign editor, etc.). */
  renderEdit?: (args: { row: any; onDone: () => void; onCancel: () => void }) => React.ReactNode;
  /** When set, Edit navigates to this URL instead of opening the modal. */
  editHref?: (row: any) => string | null | undefined;
}) {
  const [items, setItems] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [fv, setFv] = useState<Record<string, string>>(initialFilters ?? {});
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState<{ row?: any } | null>(null);
  const { notify, toastNode } = useToast();
  const { confirm: askConfirm, promptNode } = usePrompt();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ page: String(page), limit: String(limit) });
      if (q) qs.set("q", q);
      Object.entries(fv).forEach(([k, v]) => v && qs.set(k, v));
      const r = await call<{ items: any[]; total: number }>("GET", `${adminApi("r/" + resource)}?${qs}`);
      setItems(r.items);
      setTotal(r.total);
    } catch (e) {
      notify((e as Error).message, true);
    } finally {
      setLoading(false);
    }
  }, [resource, page, limit, q, fv, notify]);

  useEffect(() => {
    const t = setTimeout(load, q ? 250 : 0);
    return () => clearTimeout(t);
  }, [load, q]);

  async function act(row: any, a: RowAct) {
    const blocked = a.guard?.(row);
    if (blocked) {
      notify(blocked, true);
      return;
    }
    if (a.confirm) {
      const ok = await askConfirm({
        title: a.label,
        message: a.confirm,
        tone: "danger",
        confirmLabel: a.label,
      });
      if (!ok) return;
    }
    try {
      await call("PATCH", `${adminApi("r/" + resource)}/${row.id}`, a.body);
      notify(`${a.label} ✓`);
      load();
    } catch (e) {
      notify((e as Error).message, true);
    }
  }
  async function remove(row: any) {
    const msg =
      resource === "media"
        ? "Delete this file permanently? It will be removed from storage and the media library."
        : "Delete this record permanently?";
    const ok = await askConfirm({
      title: "Delete",
      message: msg,
      tone: "danger",
      confirmLabel: "Delete",
    });
    if (!ok) return;
    try {
      await call("DELETE", `${adminApi("r/" + resource)}/${row.id}`);
      notify("Deleted");
      load();
    } catch (e) {
      notify((e as Error).message, true);
    }
  }

  const pages = Math.max(1, Math.ceil(total / limit));
  const hasActions = rowActions.length > 0 || canEdit;
  const canMutate = canEdit && (fields.length > 0 || !!renderEdit);
  const body = (
      <>
        <div className="toolbar">
          {searchable && (
            <input
              className="input"
              placeholder="Search…"
              value={q}
              onChange={(e) => {
                setPage(1);
                setQ(e.target.value);
              }}
            />
          )}
          {filters.map((f) => (
            <select
              key={f.key}
              className="select"
              value={fv[f.key] ?? ""}
              onChange={(e) => {
                setPage(1);
                setFv((p) => ({ ...p, [f.key]: e.target.value }));
              }}
            >
              <option value="">{f.label}: all</option>
              {f.options.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          ))}
          <div className="spacer" />
          <span className="muted small">{fmtNum(total)} total</span>
          {canEdit && canCreate && !hideCreate && fields.length > 0 && !createHref && (
            <button className="btn primary" onClick={() => setModal({})}>
              + {createLabel}
            </button>
          )}
          {canEdit && canCreate && !hideCreate && createHref && (
            <a className="btn primary" href={createHref}>
              + {createLabel}
            </a>
          )}
        </div>
        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr>
                {columns.map((c) => (
                  <th key={c.key + c.label} className={c.type === "num" || c.type === "inr" ? "num" : ""}>
                    {c.label}
                  </th>
                ))}
                {hasActions && <th />}
              </tr>
            </thead>
            <tbody>
              {items.map((row) => (
                <tr key={row.id}>
                  {columns.map((c) => (
                    <td key={c.key + c.label} className={c.type === "num" || c.type === "inr" ? "num" : ""}>
                      <Cell col={c} row={row} />
                    </td>
                  ))}
                  {hasActions && (
                    <td>
                      <div className="row-actions">
                        {canEdit &&
                          rowActions
                            .filter((a) => !a.when || a.when.in.includes(getPath(row, a.when.key)))
                            .map((a) => (
                              <button
                                key={a.label}
                                className={`btn sm ${a.tone ?? ""}`}
                                onClick={() => act(row, a)}
                              >
                                {a.label}
                              </button>
                            ))}
                        {canMutate &&
                          (() => {
                            const href = editHref?.(row);
                            if (href) {
                              return (
                                <Link className="btn sm" href={href}>
                                  Edit
                                </Link>
                              );
                            }
                            return (
                              <button className="btn sm" onClick={() => setModal({ row })}>
                                Edit
                              </button>
                            );
                          })()}
                        {canEdit && canDelete && (
                          <button className="btn sm danger" onClick={() => remove(row)}>
                            Delete
                          </button>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          {!loading && items.length === 0 && (
            <div className="empty">
              {q || Object.values(fv).some(Boolean) ? (
                <>
                  <div className="e-title">No matches</div>
                  <div>No records match the current search or filters.</div>
                </>
              ) : (
                <>
                  <div className="e-title">{emptyText}</div>
                  {emptyHint && <p className="empty-hint">{emptyHint}</p>}
                  {canEdit && canCreate && !hideCreate && fields.length > 0 && !createHref && (
                    <button type="button" className="btn primary" style={{ marginTop: 14 }} onClick={() => setModal({})}>
                      + {createLabel}
                    </button>
                  )}
                  {canEdit && canCreate && !hideCreate && createHref && (
                    <a className="btn primary" style={{ marginTop: 14, display: "inline-flex" }} href={createHref}>
                      + {createLabel}
                    </a>
                  )}
                </>
              )}
            </div>
          )}
          {loading && items.length === 0 && <div className="empty">Loading…</div>}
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
      </>
  );

  return (
    <div className={plain ? "" : "card"}>
      {title && (
        <div className="card-head">
          <h2>{title}</h2>
          {aside && <span className="aside">{aside}</span>}
        </div>
      )}
      {body}
      {modal && (
        <Modal
          title={modal.row ? `Edit ${title ?? resource}` : `${createLabel} ${title ?? ""}`}
          onClose={() => setModal(null)}
          wide={!!(modal.row && renderEdit)}
        >
          {modal.row && renderEdit ? (
            renderEdit({
              row: modal.row,
              onCancel: () => setModal(null),
              onDone: () => {
                setModal(null);
                notify("Saved");
                load();
              },
            })
          ) : (
            <ResourceForm
              resource={resource}
              fields={
                !modal.row && total === 0 && emptyDefaults
                  ? fields.map((f) => (f.key in emptyDefaults ? { ...f, default: emptyDefaults[f.key] } : f))
                  : fields
              }
              row={modal.row}
              onCancel={() => setModal(null)}
              onDone={() => {
                setModal(null);
                notify("Saved");
                load();
              }}
            />
          )}
        </Modal>
      )}
      {promptNode}
      {toastNode}
    </div>
  );
}
