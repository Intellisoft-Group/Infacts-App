"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { levelLabel, NEWS_PLACE_HIERARCHY } from "@/lib/location-labels";
import { adminApi, call, Modal, usePrompt, useToast } from "./client";
import { ResourceForm, type Fld } from "./ResourceManager";

type Loc = {
  id: string;
  name: string;
  nameTe?: string | null;
  nameHi?: string | null;
  level: string;
  parentId?: string | null;
  parent?: Loc | null;
};

const LEVEL_LABEL: Record<string, string> = {
  STATE: levelLabel("STATE"),
  DISTRICT: levelLabel("DISTRICT"),
  MANDAL: levelLabel("MANDAL"),
  LOCALITY: levelLabel("LOCALITY"),
  PINCODE: levelLabel("PINCODE"),
};

/** Default level when adding a child under this node. */
const CHILD_LEVEL: Record<string, string | null> = {
  STATE: "DISTRICT",
  DISTRICT: "MANDAL",
  MANDAL: "LOCALITY",
  LOCALITY: "PINCODE",
  PINCODE: null,
};

const LEVEL_OPTIONS = [
  { value: "STATE", label: levelLabel("STATE") },
  { value: "DISTRICT", label: levelLabel("DISTRICT") },
  { value: "MANDAL", label: levelLabel("MANDAL") },
  { value: "LOCALITY", label: levelLabel("LOCALITY") },
  { value: "PINCODE", label: "PIN code" },
];

const FIELDS: Fld[] = [
  { key: "name", label: "Name", required: true },
  { key: "nameTe", label: "Telugu name" },
  { key: "nameHi", label: "Hindi name" },
  {
    key: "level",
    label: "Level",
    type: "select",
    required: true,
    options: LEVEL_OPTIONS,
    default: "STATE",
    help: `News places: ${NEWS_PLACE_HIERARCHY.replace(/ › /g, " → ")}. PIN is search-only, not used for stories or the reader place.`,
  },
  {
    key: "parentId",
    label: "Parent",
    type: "select",
    showWhen: { key: "level", in: ["DISTRICT", "MANDAL", "LOCALITY", "PINCODE"] },
    // Prefer "Add child" on a tree row (presets parentId). Dropdown lists are capped.
    optionsFrom: {
      resource: "locations",
      labelKey: "name",
      dependsOn: "level",
      filterMap: {
        DISTRICT: { level: "STATE" },
        MANDAL: { level: "DISTRICT" },
        LOCALITY: { level: "MANDAL" },
        PINCODE: { level: "LOCALITY" },
        STATE: null,
      },
      labelExtraKey: "level",
    },
    help: `News path: ${NEWS_PLACE_HIERARCHY.replace(/ › /g, " → ")}. PIN under ${levelLabel("LOCALITY").toLowerCase()} is search-only.`,
  },
];

function collectAncestors(loc: Loc, into: Map<string, Loc>) {
  into.set(loc.id, loc);
  let p = loc.parent ?? null;
  while (p) {
    into.set(p.id, {
      ...p,
      parentId: p.parent?.id ?? p.parentId ?? null,
    });
    p = p.parent ?? null;
  }
}

async function fetchLocs(params: Record<string, string>) {
  const qs = new URLSearchParams({ limit: "500", ...params });
  return call<{ items: Loc[]; total: number }>("GET", `${adminApi("r/locations")}?${qs}`);
}


export default function LocationsTree({ canEdit }: { canEdit: boolean }) {
  const { notify, toastNode } = useToast();
  const { confirm: askConfirm, promptNode } = usePrompt();
  const [roots, setRoots] = useState<Loc[]>([]);
  const [childrenByParent, setChildrenByParent] = useState<Record<string, Loc[]>>({});
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const [loadingRoots, setLoadingRoots] = useState(true);
  const [loadingKids, setLoadingKids] = useState<Set<string>>(() => new Set());
  const [q, setQ] = useState("");
  const [modal, setModal] = useState<{ row?: Loc; preset?: Record<string, unknown> } | null>(null);

  const loadRoots = useCallback(async () => {
    setLoadingRoots(true);
    try {
      const r = await fetchLocs({ level: "STATE" });
      setRoots(r.items.slice().sort((a, b) => a.name.localeCompare(b.name)));
    } catch (e) {
      notify((e as Error).message, true);
    } finally {
      setLoadingRoots(false);
    }
  }, [notify]);

  const reloadChildren = useCallback(
    async (parentId: string) => {
      setLoadingKids((s) => new Set(s).add(parentId));
      try {
        const r = await fetchLocs({ parentId });
        const kids = r.items.slice().sort((a, b) => a.name.localeCompare(b.name));
        setChildrenByParent((p) => ({ ...p, [parentId]: kids }));
        if (r.total > kids.length) {
          notify(`Showing ${kids.length} of ${r.total} places — use search for the rest`, false);
        }
      } catch (e) {
        notify((e as Error).message, true);
      } finally {
        setLoadingKids((s) => {
          const n = new Set(s);
          n.delete(parentId);
          return n;
        });
      }
    },
    [notify]
  );

  useEffect(() => {
    void loadRoots();
  }, [loadRoots]);

  function toggle(id: string) {
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
        if (!childrenByParent[id]) void reloadChildren(id);
      }
      return next;
    });
  }

  const prevQ = useRef("");
  useEffect(() => {
    const term = q.trim();
    if (!term) {
      if (prevQ.current) void loadRoots();
      prevQ.current = "";
      return;
    }
    prevQ.current = term;
    const t = setTimeout(async () => {
      try {
        const r = await fetchLocs({ q: term });
        const map = new Map<string, Loc>();
        const expand = new Set<string>();
        for (const item of r.items) {
          collectAncestors(item, map);
          let p = item.parent ?? null;
          while (p) {
            expand.add(p.id);
            p = p.parent ?? null;
          }
        }
        const byParent: Record<string, Loc[]> = {};
        for (const node of map.values()) {
          const pid = node.parentId ?? node.parent?.id;
          if (!pid) continue;
          (byParent[pid] ??= []).push(node);
        }
        for (const k of Object.keys(byParent)) {
          byParent[k].sort((a, b) => a.name.localeCompare(b.name));
        }
        setChildrenByParent((prev) => ({ ...prev, ...byParent }));
        setOpen((s) => {
          const n = new Set(s);
          expand.forEach((id) => n.add(id));
          return n;
        });
        setRoots(
          [...map.values()]
            .filter((n) => n.level === "STATE")
            .sort((a, b) => a.name.localeCompare(b.name))
        );
      } catch (e) {
        notify((e as Error).message, true);
      }
    }, 280);
    return () => clearTimeout(t);
  }, [q, notify, loadRoots]);

  const rows = useMemo(() => {
    const out: { loc: Loc; depth: number; isLast: boolean; guides: boolean[] }[] = [];
    const walk = (nodes: Loc[], depth: number, guides: boolean[]) => {
      nodes.forEach((loc, i) => {
        const isLast = i === nodes.length - 1;
        out.push({ loc, depth, isLast, guides });
        if (open.has(loc.id) && CHILD_LEVEL[loc.level]) {
          walk(childrenByParent[loc.id] ?? [], depth + 1, [...guides, !isLast]);
        }
      });
    };
    walk(roots, 0, []);
    return out;
  }, [roots, open, childrenByParent]);

  async function remove(loc: Loc) {
    const ok = await askConfirm({
      title: "Delete place",
      message: `Delete “${loc.name}”? Places under it must be removed first.`,
      tone: "danger",
      confirmLabel: "Delete",
    });
    if (!ok) return;
    try {
      await call("DELETE", `${adminApi("r/locations")}/${loc.id}`);
      notify("Deleted");
      if (loc.level === "STATE" || !loc.parentId) {
        setQ("");
        await loadRoots();
      } else {
        setOpen((s) => new Set(s).add(loc.parentId!));
        await reloadChildren(loc.parentId!);
      }
    } catch (e) {
      notify((e as Error).message, true);
    }
  }

  async function afterSave(item: Loc) {
    setModal(null);
    notify("Saved");
    if (item.level === "STATE" || !item.parentId) {
      await loadRoots();
      return;
    }
    setOpen((s) => new Set(s).add(item.parentId!));
    await reloadChildren(item.parentId!);
  }

  const empty = !loadingRoots && roots.length === 0 && !q.trim();

  return (
    <div className="card">
      <div className="card-head">
        <span className="aside">News: {NEWS_PLACE_HIERARCHY.replace(/ › /g, " → ")} · PIN search only</span>
      </div>

      <div className="toolbar">
        <input
          className="input"
          placeholder="Search places…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Search locations"
        />
        <div className="spacer" />
        {canEdit && (
          <>
            <label className="btn sm" style={{ cursor: "pointer" }}>
              Import CSV
              <input
                type="file"
                accept=".csv,text/csv"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (!f) return;
                  void (async () => {
                    try {
                      const csv = await f.text();
                      const res = await call<{ created: number; errors: string[] }>("POST", adminApi("locations/import"), { csv });
                      notify(
                        res.errors?.length
                          ? `Imported ${res.created}; ${res.errors.length} row error(s)`
                          : `Imported ${res.created} place(s)`
                      );
                      setQ("");
                      await loadRoots();
                    } catch (err) {
                      notify((err as Error).message, true);
                    }
                  })();
                }}
              />
            </label>
            <button type="button" className="btn primary" onClick={() => setModal({ preset: { level: "STATE" } })}>
              + Add location
            </button>
          </>
        )}
      </div>

      {loadingRoots && <div className="empty">Loading…</div>}

      {empty && (
        <div className="empty">
          <div className="e-title">No places yet</div>
          <p className="empty-hint">
            News tree: {NEWS_PLACE_HIERARCHY.replace(/ › /g, " → ")}. PIN codes sit under {levelLabel("LOCALITY").toLowerCase()}s for search
            only.
          </p>
          {canEdit && (
            <button type="button" className="btn primary" style={{ marginTop: 14 }} onClick={() => setModal({ preset: { level: "STATE" } })}>
              + Add location
            </button>
          )}
        </div>
      )}

      {!loadingRoots && roots.length > 0 && (
        <ul className="loc-tree" role="tree">
          {rows.map(({ loc, depth, isLast, guides }) => {
            const canExpand = !!CHILD_LEVEL[loc.level];
            const expanded = open.has(loc.id);
            const busy = loadingKids.has(loc.id);
            return (
              <li key={loc.id} className="loc-tree-row" role="treeitem" aria-expanded={canExpand ? expanded : undefined}>
                <span className="loc-tree-guides" aria-hidden>
                  {guides.map((draw, i) => (
                    <span key={i} className={`loc-tree-rail${draw ? " on" : ""}`} />
                  ))}
                  {depth > 0 && <span className={`loc-tree-elbow${isLast ? " last" : ""}`} />}
                </span>

                {canExpand ? (
                  <button
                    type="button"
                    className={`loc-tree-chevron${expanded ? " open" : ""}`}
                    aria-label={expanded ? "Collapse" : "Expand"}
                    onClick={() => toggle(loc.id)}
                  >
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden>
                      <path d="M9 6l6 6-6 6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </button>
                ) : (
                  <span className="loc-tree-chevron leaf" />
                )}

                <span className="loc-tree-main">
                  <span className="loc-tree-body">
                    <span className="loc-tree-name">{loc.name}</span>
                    <span className="badge chip-cat">{LEVEL_LABEL[loc.level] ?? loc.level}</span>
                    {busy && <span className="muted small">Loading…</span>}
                  </span>

                  {canEdit && (
                    <span className="loc-tree-actions row-actions">
                      {canExpand && (
                        <button
                          type="button"
                          className="btn sm"
                          onClick={() =>
                            setModal({
                              preset: {
                                level: CHILD_LEVEL[loc.level] ?? "LOCALITY",
                                parentId: loc.id,
                              },
                            })
                          }
                        >
                          Add child
                        </button>
                      )}
                      <button type="button" className="btn sm" onClick={() => setModal({ row: loc })}>
                        Edit
                      </button>
                      <button type="button" className="btn sm danger" onClick={() => void remove(loc)}>
                        Delete
                      </button>
                    </span>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      {!loadingRoots && !!q.trim() && roots.length === 0 && (
        <div className="empty">
          <div className="e-title">No matches</div>
          <div>No places match “{q.trim()}”.</div>
        </div>
      )}

      {modal && (
        <Modal title={modal.row ? "Edit location" : "Add location"} onClose={() => setModal(null)}>
          <ResourceForm
            resource="locations"
            fields={FIELDS.map((f) => {
              if (!modal.row && modal.preset && f.key in modal.preset) {
                return { ...f, default: modal.preset[f.key] };
              }
              return f;
            })}
            row={modal.row}
            onCancel={() => setModal(null)}
            onDone={(item) => void afterSave(item)}
            submitLabel={modal.row ? "Save changes" : "Create"}
          />
        </Modal>
      )}
      {promptNode}
      {toastNode}
    </div>
  );
}
