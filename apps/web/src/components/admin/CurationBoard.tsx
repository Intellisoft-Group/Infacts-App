"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { call, useToast } from "./client";
import { EmptyState, fmtDate, fmtNum } from "./ui";

export type CurItem = {
  id: string;
  headline: string;
  category: string | null;
  views: number;
  publishedAt: string | null;
  rank: number | null;
};

export default function CurationBoard({ items, canEdit }: { items: CurItem[]; canEdit: boolean }) {
  const router = useRouter();
  const { notify, toastNode } = useToast();
  const [ranks, setRanks] = useState<Record<string, string>>(() =>
    Object.fromEntries(items.map((i) => [i.id, i.rank?.toString() ?? ""]))
  );
  const pinned = items.filter((i) => i.rank !== null).sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0));

  async function save(id: string, clear = false) {
    const v = clear ? null : ranks[id] === "" ? null : Number(ranks[id]);
    if (!clear && v !== null && pinned.length >= 5 && !items.find((i) => i.id === id)?.rank) {
      notify("At most 5 curated pins. Remove one first.", true);
      return;
    }
    try {
      await call("PATCH", `/api/v1/admin/stories/${id}`, { curatedRank: v });
      if (clear) setRanks((p) => ({ ...p, [id]: "" }));
      notify(v === null ? "Unpinned" : `Pinned at #${v}`);
      router.refresh();
    } catch (e) {
      notify((e as Error).message, true);
    }
  }

  return (
    <div className="stack">
      <section className="card">
        <div className="card-head">
          <h2>Top of feed · {pinned.length}/5 pinned</h2>
          <span className="aside">{canEdit ? "Pin a story below to place it here" : "View only"}</span>
        </div>
        {pinned.length === 0 && <EmptyState title="Nothing pinned" hint="The feed is purely chronological." />}
        {pinned.map((p) => (
          <div key={p.id} className="setting-row" style={{ padding: "0 18px", minHeight: 52 }}>
            <span aria-hidden="true" style={{ color: "var(--grey-400)", letterSpacing: -2 }}>
              ⋮⋮
            </span>
            <span style={{ width: 22, fontFamily: "var(--font-space), sans-serif", fontWeight: 700 }}>{p.rank}</span>
            <span className="cell-title clip" style={{ flex: 1 }}>
              {p.headline}
            </span>
            <span className="badge chip-cat">Pinned</span>
            {canEdit && (
              <button className="btn sm" onClick={() => save(p.id, true)}>
                Remove
              </button>
            )}
          </div>
        ))}
      </section>
      <div className="card" id="stories">
        <div className="card-head">
          <h2>Published stories</h2>
          <span className="aside">Boost a story by giving it a pin rank</span>
        </div>
        <div className="table-wrap">
        <table className="tbl">
          <thead>
            <tr>
              <th>Published story</th>
              <th>Category</th>
              <th className="num">Views</th>
              <th>Published</th>
              <th>Pin rank</th>
            </tr>
          </thead>
          <tbody>
            {items.map((i) => (
              <tr key={i.id}>
                <td>
                  <Link href={`/admin/posts/${i.id}`} className="cell-title clip" style={{ display: "block" }}>
                    {i.headline}
                  </Link>
                </td>
                <td>{i.category ? <span className="badge chip-cat">{i.category}</span> : "—"}</td>
                <td className="num">{fmtNum(i.views)}</td>
                <td className="small muted">{fmtDate(i.publishedAt)}</td>
                <td>
                  {canEdit ? (
                    <div className="actions" style={{ flexWrap: "nowrap" }}>
                      <select
                        className="select"
                        style={{ width: 90, height: 30 }}
                        value={ranks[i.id] ?? ""}
                        onChange={(e) => setRanks((p) => ({ ...p, [i.id]: e.target.value }))}
                      >
                        <option value="">—</option>
                        {[1, 2, 3, 4, 5].map((n) => (
                          <option key={n} value={n}>
                            #{n}
                          </option>
                        ))}
                      </select>
                      <button className="btn sm" onClick={() => save(i.id)}>
                        Save
                      </button>
                    </div>
                  ) : (
                    i.rank ?? "—"
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {items.length === 0 && <EmptyState title="No published stories" />}
        </div>
      </div>
      {toastNode}
    </div>
  );
}
