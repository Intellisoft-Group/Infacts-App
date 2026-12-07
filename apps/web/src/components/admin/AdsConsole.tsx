"use client";
import { useRef, useState } from "react";
import { adminApi, call, useToast } from "./client";

export type FormatRow = { id: string; name: string; where: string; live: number | null; feedReady?: boolean };

/** Formats that enter the Reader feed (matched to Prisma AdFormat). */
const FEED_READY = new Set(["sponsored_card", "video", "carousel", "local_business", "lead_form"]);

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
            <span className="label">Max ads per feed page</span>
            <select
              className="select"
              value={maxPerDay}
              disabled={!canEdit}
              onChange={(e) => {
                const n = Number(e.target.value);
                setMax(n);
                save({ maxPerDay: n }, `Saved · max ${n} ads per feed page`);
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
        <p className="muted small" style={{ margin: 0 }}>
          One ad after every N news cards, capped by <b>max ads per feed page</b>. Formats default on unless toggled
          off. (Setting key <code>ads.maxPerReaderPerDay</code> is legacy naming — it is a page cap, not a daily
          reader store.)
        </p>
        {!canEdit && <span className="muted small">View only — you can&apos;t change the feed frequency.</span>}
      </section>

      <section className="card" style={{ padding: "8px 18px 10px" }}>
        <h2 style={{ margin: "10px 0 6px", fontSize: 16 }}>In-feed formats</h2>
        {formats
          .filter((f) => f.feedReady ?? FEED_READY.has(f.id))
          .map((f) => {
          const on = enabled[f.id] ?? true;
          return (
            <div className="setting-row" key={f.id} style={{ minHeight: 52 }}>
              <span style={{ display: "flex", flexDirection: "column", gap: 1, flexGrow: 1, minWidth: 0 }}>
                <span className="t">{f.name}</span>
                <span className="h">{f.where}</span>
              </span>
              <span style={{ fontSize: 12, color: "var(--grey-600)", whiteSpace: "nowrap" }}>{f.live === null ? "—" : f.live > 0 ? `${f.live} live` : "none"}</span>
              <button
                type="button"
                role="switch"
                aria-checked={on}
                aria-label={f.name}
                className="switch sm"
                disabled={!canEdit}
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
