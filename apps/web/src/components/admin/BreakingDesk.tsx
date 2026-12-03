"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { levelLabel } from "@/lib/location-labels";
import { call, useToast } from "./client";
import { LocationLevelSearch } from "./LocationLevelSearch";
import { useLocationCascade, type CascadeLocation } from "./useLocationCascade";
import { Badge, EmptyState, Kpi } from "./ui";

const wc = (t: string) => t.trim().split(/\s+/).filter(Boolean).length;

export type BreakingItem = {
  id: string;
  headline: string;
  status: string;
  publishedAt: string | null;
  location: string | null;
  editions: string[];
  by: string | null;
  push: boolean;
};
export type BreakingKpis = { pinnedNow: number; pinnedToday: number; pushToday: number; waiting: number };

const LANG: Record<string, string> = { te: "Telugu", en: "English", hi: "Hindi", ta: "Tamil", kn: "Kannada" };
const hm = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kolkata" }) : "—");

export default function BreakingDesk({
  items,
  kpis,
  categories,
  locations,
  canEdit,
}: {
  items: BreakingItem[];
  kpis: BreakingKpis;
  categories: { id: string; nameEn: string }[];
  /** STATE rows seed the state typeahead; lower levels are searched via API */
  locations: CascadeLocation[];
  canEdit: boolean;
}) {
  const router = useRouter();
  const { notify, toastNode } = useToast();
  const [headline, setHeadline] = useState("");
  const [body, setBody] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [locationId, setLocationId] = useState("");
  const [reach, setReach] = useState("DISTRICT");
  const [busy, setBusy] = useState(false);
  const words = wc(headline) + wc(body);
  const { stateSel, districtSel, mandalSel, townSel, townParentId, states, remember } = useLocationCascade(locations, locationId);



  async function publish(e: React.FormEvent) {
    e.preventDefault();
    if (words > 80) return notify("Headline + body must be ≤ 80 whitespace words combined", true);
    setBusy(true);
    try {
      await call("POST", "/api/v1/admin/stories", {
        kind: "BREAKING",
        breaking: true,
        pushOnPublish: true,
        reach,
        categoryId: categoryId || null,
        locationId: locationId || null,
        editions: [{ language: "en", headline, body }],
        action: "publish",
      });
      notify("Breaking story is live");
      setHeadline("");
      setBody("");
      router.refresh();
    } catch (e2) {
      notify((e2 as Error).message, true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={`side-layout${canEdit ? " aside-360" : ""}`}>
      <div className="editor-main">
        <div className="grid-kpi">
          <Kpi compact label="Pinned now" value={kpis.pinnedNow} />
          <Kpi compact label="Pinned today" value={kpis.pinnedToday} />
          <Kpi compact label="Breaking push sent" value={kpis.pushToday} />
          <Kpi compact label="Needs approval" value={kpis.waiting} alert={kpis.waiting > 0} />
        </div>
        <section className="card">
          <div className="card-head">
            <h2>Breaking stories</h2>
          </div>
          <div className="table-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Story</th>
                  <th>Languages</th>
                  <th>Pinned</th>
                  <th>Push</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {items.map((i) => {
                  const live = i.status === "PUBLISHED";
                  const waiting = i.status === "IN_REVIEW";
                  return (
                    <tr key={i.id}>
                      <td style={{ maxWidth: 300 }}>
                        <Link href={`/admin/posts/${i.id}`} className="cell-title clip">
                          {i.headline}
                        </Link>
                        <span className="cell-sub">{i.location ?? "All locations"}</span>
                      </td>
                      <td>{i.editions.map((l) => LANG[l] ?? l).join(", ") || "—"}</td>
                      <td className="muted">
                        {live ? hm(i.publishedAt) : waiting ? "Requested" : "—"}
                        {i.by ? ` · ${i.by}` : ""}
                      </td>
                      <td>{i.push ? (live ? "Sent" : "Waiting") : "—"}</td>
                      <td>{waiting ? <span className="badge warning">Needs approval</span> : live ? <span className="badge success">Pinned</span> : <Badge>{i.status}</Badge>}</td>
                      <td>
                        {canEdit && (
                          <div className="row-actions">
                            {waiting && (
                              <button
                                className="btn sm primary"
                                onClick={async () => {
                                  try {
                                    await call("PATCH", `/api/v1/admin/stories/${i.id}`, { action: "publish" });
                                    notify("Approved and pinned");
                                    router.refresh();
                                  } catch (e) {
                                    notify((e as Error).message, true);
                                  }
                                }}
                              >
                                Approve
                              </button>
                            )}
                            {live && (
                              <button
                                className="btn sm"
                                onClick={async () => {
                                  try {
                                    await call("PATCH", `/api/v1/admin/stories/${i.id}`, { breaking: false, kind: "NEWS" });
                                    notify("Unpinned");
                                    router.refresh();
                                  } catch (e) {
                                    notify((e as Error).message, true);
                                  }
                                }}
                              >
                                Unpin
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {items.length === 0 && <EmptyState title="No breaking stories" hint="Pin a story as breaking from the panel on the right." />}
          </div>
        </section>
      </div>

      {canEdit && (
        <aside style={{ minWidth: 0 }}>
          <form className="card acct-card" style={{ padding: 18, gap: 12 }} onSubmit={publish}>
            <h2 style={{ fontSize: 16 }}>Publish breaking news</h2>
            <label className="field" style={{ marginBottom: 0 }}>
              <span className="label">Headline</span>
              <input className="input" required value={headline} onChange={(e) => setHeadline(e.target.value)} maxLength={140} />
            </label>
            <label className="field" style={{ marginBottom: 0 }}>
              <span className="label" style={{ display: "flex", justifyContent: "space-between" }}>
                <span>Body</span>
                <span className={`count${words > 80 ? " over" : ""}`}>{words} / 80 combined</span>
              </span>
              <textarea className="textarea" required value={body} onChange={(e) => setBody(e.target.value)} />
            </label>
            <label className="field" style={{ marginBottom: 0 }}>
              <span className="label">Category</span>
              <select className="select" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                <option value="">— none —</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nameEn}
                  </option>
                ))}
              </select>
            </label>
            <label className="field" style={{ marginBottom: 0 }}>
              <span className="label">State</span>
              <LocationLevelSearch
                level="STATE"
                seed={states}
                valueId={stateSel?.id}
                valueLabel={stateSel?.name}
                onPick={(hit) => {
                  remember({ id: hit.id, name: hit.name, level: hit.level || "STATE", parentId: hit.parentId ?? null });
                  setLocationId(hit.id);
                }}
                onClear={() => setLocationId("")}
              />
            </label>
            <label className="field" style={{ marginBottom: 0 }}>
              <span className="label">District</span>
              <LocationLevelSearch
                level="DISTRICT"
                parentId={stateSel?.id}
                valueId={districtSel?.id}
                valueLabel={districtSel?.name}
                disabled={!stateSel}
                emptyParentLabel="Pick a state first"
                onPick={(hit) => {
                  remember({
                    id: hit.id,
                    name: hit.name,
                    level: hit.level || "DISTRICT",
                    parentId: hit.parentId ?? stateSel?.id,
                  });
                  setLocationId(hit.id);
                }}
                onClear={() => setLocationId(stateSel?.id || "")}
              />
            </label>
            <label className="field" style={{ marginBottom: 0 }}>
              <span className="label">Mandal</span>
              <LocationLevelSearch
                level="MANDAL"
                parentId={districtSel?.id}
                valueId={mandalSel?.id}
                valueLabel={mandalSel?.name}
                disabled={!districtSel}
                emptyParentLabel="Pick a district first"
                onPick={(hit) => {
                  remember({
                    id: hit.id,
                    name: hit.name,
                    level: hit.level || "MANDAL",
                    parentId: hit.parentId ?? districtSel?.id,
                  });
                  setLocationId(hit.id);
                }}
                onClear={() => setLocationId(districtSel?.id || "")}
              />
            </label>
            <label className="field" style={{ marginBottom: 0 }}>
              <span className="label">{levelLabel("LOCALITY")}</span>
              <LocationLevelSearch
                level="LOCALITY"
                parentId={townParentId}
                valueId={townSel?.id}
                valueLabel={townSel?.name}
                disabled={!townParentId}
                emptyParentLabel="Pick a mandal first"
                onPick={(hit) => {
                  remember({ id: hit.id, name: hit.name, level: hit.level || "LOCALITY", parentId: hit.parentId ?? townParentId });
                  setLocationId(hit.id);
                }}
                onClear={() => setLocationId(townParentId || districtSel?.id || stateSel?.id || "")}
              />
              <span className="help">Search within the selected mandal.</span>
            </label>
            <label className="field" style={{ marginBottom: 0 }}>
              <span className="label">Reach</span>
              <select className="select" value={reach} onChange={(e) => setReach(e.target.value)}>
                {["LOCAL", "DISTRICT", "STATE", "NATIONAL"].map((r) => (
                  <option key={r} value={r}>
                    {r.charAt(0) + r.slice(1).toLowerCase()}
                  </option>
                ))}
              </select>
            </label>
            <div className="setting-row" style={{ minHeight: 40, borderTop: 0 }}>
              <span className="t">Push to all readers (always on for breaking)</span>
              <button type="button" role="switch" aria-checked={true} aria-label="Push to all readers" className="switch sm" disabled aria-disabled="true" />
            </div>
            <span className="help">Every breaking news card alerts every registered device (headline only).</span>
            <button className="btn primary block" disabled={busy || words > 80}>
              {busy ? "Publishing…" : "Pin as breaking"}
            </button>
          </form>
        </aside>
      )}
      {toastNode}
    </div>
  );
}