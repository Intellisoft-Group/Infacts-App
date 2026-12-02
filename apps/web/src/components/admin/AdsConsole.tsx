"use client";
import { useRef, useState } from "react";
import { adminApi, call, useToast } from "./client";

export type FormatRow = { id: string; name: string; where: string; live: number | null; feedReady?: boolean };

/** Formats that actually enter the Reader feed today. */
const FEED_READY = new Set(["sponsored_card"]);

/** "Feed frequency" + "Ad formats" cards of AdminAds. Saved straight to the app config. */
export default function AdsConsole({
  canEdit,
  every: every0,
  maxPerDay: max0,
  formats,
  enabled: enabled0,
}: {
  canEdit: boolean;
  every: number;
  maxPerDay: number;
  formats: FormatRow[];
  enabled: Record<string, boolean>;
}) {
  const [every, setEvery] = useState(every0);
  const [maxPerDay, setMax] = useState(max0);
  const [enabled, setEnabled] = useState<Record<string, boolean>>(enabled0);
  const { notify, toastNode } = useToast();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  async function save(body: Record<string, unknown>, ok: string) {
    try {
      await call("PUT", adminApi("ads-config"), body);
      notify(ok);
    } catch (e) {
      notify((e as Error).message, true);
    }
  }
  function step(n: number) {
    const v = Math.min(12, Math.max(2, n));
    if (v === every) return;
    setEvery(v);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => save({ every: v }, `Saved · one ad every ${v} cards`), 500);
  }
  function flip(id: string) {
    if (!FEED_READY.has(id)) return;
    const next = { ...enabled, [id]: !(enabled[id] ?? true) };
    setEnabled(next);
    save({ formats: next }, "Format updated");
  }

  const strip = Array.from({ length: 15 }, (_, k) => (k + 1) % (every + 1) === 0);
  const maxOptions = Array.from(new Set([5, 10, 20, 30, 50, 100, maxPerDay])).sort((a, b) => a - b);

  return (
    <div className="cols-2">
      <section className="card acct-card" style={{ padding: 18, gap: 14 }}>
        <h2 style={{ fontSize: 16 }}>Feed frequency</h2>
        <div className="actions" style={{ gap: 12 }}>
          <span style={{ fontSize: 14 }}>One ad after every</span>
          <span className="stepper">
            <button type="button" aria-label="Fewer cards between ads" disabled={!canEdit || every <= 2} onClick={() => step(every - 1)}>
              −
            </button>
            <output aria-live="polite">{every}</output>
            <button type="button" aria-label="More cards between ads" disabled={!canEdit || every >= 12} onClick={() => step(every + 1)}>
              +
            </button>
          </span>
          <span style={{ fontSize: 14 }}>news cards</span>
        </div>
        <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }} aria-label="Preview of the feed order">
          {strip.map((ad, i) => (
            <span
              key={i}
              style={{
                width: 22,
                height: 34,
                borderRadius: 5,
                background: ad ? "var(--brand)" : "var(--line)",
                color: ad ? "#fff" : "var(--grey-600)",
                fontSize: 10,
                fontWeight: 800,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {ad ? "AD" : "N"}
            </span>
          ))}
        </div>
        <div className="form-grid">
          <label className="field" style={{ marginBottom: 0 }}>
            <span className="label">Max ads per reader per day</span>
            <select
              className="select"
              value={maxPerDay}
              disabled={!canEdit}
              onChange={(e) => {
                const n = Number(e.target.value);
                setMax(n);
                save({ maxPerDay: n }, "Saved");
              }}
            >
              {maxOptions.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label className="field" style={{ marginBottom: 0 }}>
            <span className="label">Apply to</span>
            <select className="select" disabled value="all">
              <option value="all">All editions</option>
            </select>
          </label>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13, color: "var(--grey-700)" }}>
          <span>✓ Never next to tragic news</span>
          <span>✓ Never two ads in a row</span>
          <span>✓ Political ads need super-admin approval</span>
        </div>
        {!canEdit && <span className="muted small">View only — you can&apos;t change the feed frequency.</span>}
      </section>

      <section className="card" style={{ padding: "8px 18px 10px" }}>
        <h2 style={{ margin: "10px 0 6px", fontSize: 16 }}>Ad formats</h2>
        {formats.map((f) => {
          const ready = f.feedReady ?? FEED_READY.has(f.id);
          const on = ready ? (enabled[f.id] ?? true) : false;
          return (
            <div className="setting-row" key={f.id} style={{ minHeight: 52, opacity: ready ? 1 : 0.65 }}>
              <span style={{ display: "flex", flexDirection: "column", gap: 1, flexGrow: 1, minWidth: 0 }}>
                <span className="t">{f.name}</span>
                <span className="h">{ready ? f.where : `${f.where} · Not in feed yet`}</span>
              </span>
              <span style={{ fontSize: 12, color: "var(--grey-600)", whiteSpace: "nowrap" }}>{f.live === null ? "—" : f.live > 0 ? `${f.live} live` : "none"}</span>
              <button
                type="button"
                role="switch"
                aria-checked={on}
                aria-label={f.name}
                className="switch sm"
                disabled={!canEdit || !ready}
                title={ready ? undefined : "Not in feed yet"}
                onClick={() => flip(f.id)}
              />
            </div>
          );
        })}
      </section>
      {toastNode}
    </div>
  );
}
