"use client";
import { useState } from "react";
import { call, useToast } from "./client";

type Pay = { perThousandViewsINR: number; viewMinSeconds: number; countWindowDays: number; minPayoutINR: number; payoutDay: string };
type LegalDoc = { title: string; body: string };

export default function SettingsForm({
  adEvery,
  pay,
  canEdit,
  range,
  others,
  legal,
}: {
  adEvery: number;
  pay: Pay;
  canEdit: boolean;
  range: [number, number];
  others: { key: string; value: unknown }[];
  legal: { about: LegalDoc; privacy: LegalDoc; terms: LegalDoc; contact: LegalDoc };
}) {
  const { notify, toastNode } = useToast();
  const [every, setEvery] = useState(adEvery);
  const [p, setP] = useState<Pay>(pay);
  const [custom, setCustom] = useState({ key: "", value: "" });
  const [about, setAbout] = useState<LegalDoc>(legal.about);
  const [privacy, setPrivacy] = useState<LegalDoc>(legal.privacy);
  const [terms, setTerms] = useState<LegalDoc>(legal.terms);
  const [contact, setContact] = useState<LegalDoc>(legal.contact);

  async function put(key: string, value: unknown, ok: string) {
    try {
      await call("PUT", "/api/v1/admin/settings", { key, value });
      notify(ok);
    } catch (e) {
      notify((e as Error).message, true);
    }
  }

  const num = (k: keyof Pay) => (
    <input
      className="input"
      type="number"
      step="any"
      min={0}
      disabled={!canEdit}
      value={p[k] as number}
      onChange={(e) => setP({ ...p, [k]: Number(e.target.value) })}
    />
  );

  return (
    <div className="acct-grid">
      <div className="card acct-card">
        <h2>Feed ads</h2>
        <div className="field">
          <label className="label">
            Show one sponsored card every N stories: <b>{every}</b>
          </label>
          <input
            type="range"
            min={range[0]}
            max={range[1]}
            value={every}
            disabled={!canEdit}
            onChange={(e) => setEvery(Number(e.target.value))}
            style={{ width: "100%", accentColor: "var(--brand)" }}
          />
          <div className="help">
            Allowed {range[0]}–{range[1]}. Lower means more ads.
          </div>
        </div>
        {canEdit && (
          <button className="btn dark sm" onClick={() => put("ads.oneAdEveryNCards", every, "Ad frequency saved")}>
            Save ad frequency
          </button>
        )}
      </div>

      <div className="card acct-card">
        <h2>Reporter pay rules</h2>
        <div className="form-grid">
          <div className="field">
            <label className="label">₹ per 1,000 counted views</label>
            {num("perThousandViewsINR")}
          </div>
          <div className="field">
            <label className="label">Minimum seconds for a view</label>
            {num("viewMinSeconds")}
          </div>
          <div className="field">
            <label className="label">Counting window (days after publish)</label>
            {num("countWindowDays")}
          </div>
          <div className="field">
            <label className="label">Minimum payout (₹)</label>
            {num("minPayoutINR")}
          </div>
          <div className="field">
            <label className="label">Payout day</label>
            <select className="select" disabled={!canEdit} value={p.payoutDay} onChange={(e) => setP({ ...p, payoutDay: e.target.value })}>
              {["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"].map((d) => (
                <option key={d}>{d}</option>
              ))}
            </select>
          </div>
        </div>
        {canEdit && (
          <button className="btn dark sm" onClick={() => put("pay.rules", p, "Pay rules saved")}>
            Save pay rules
          </button>
        )}
      </div>

      <div className="card acct-card" style={{ gridColumn: "1 / -1" }}>
        <h2>App legal & contact</h2>
        <p className="help" style={{ marginTop: 0 }}>
          Shown in the Reader Profile footer. Opens inside the app — edit here to update without a release.
        </p>
        {(
          [
            ["legal.about", "About us", about, setAbout],
            ["legal.privacy", "Privacy policy", privacy, setPrivacy],
            ["legal.terms", "Terms of use", terms, setTerms],
            ["legal.contact", "Contact us", contact, setContact],
          ] as const
        ).map(([key, label, doc, setDoc]) => (
          <div key={key} style={{ marginBottom: 18, paddingBottom: 14, borderBottom: "1px solid var(--line)" }}>
            <div className="field">
              <label className="label">{label} — title</label>
              <input
                className="input"
                disabled={!canEdit}
                value={doc.title}
                onChange={(e) => setDoc({ ...doc, title: e.target.value })}
              />
            </div>
            <div className="field">
              <label className="label">Body</label>
              <textarea
                className="textarea"
                rows={6}
                disabled={!canEdit}
                value={doc.body}
                onChange={(e) => setDoc({ ...doc, body: e.target.value })}
                style={{ width: "100%", minHeight: 120 }}
              />
            </div>
            {canEdit && (
              <button className="btn dark sm" type="button" onClick={() => put(key, doc, `${label} saved`)}>
                Save {label.toLowerCase()}
              </button>
            )}
          </div>
        ))}
      </div>

      <div className="card acct-card">
        <h2>Other keys</h2>
        {others.length === 0 && <div className="muted small" style={{ marginBottom: 10 }}>No custom settings yet.</div>}
        {others.map((o) => (
          <div key={o.key} style={{ padding: "6px 0", borderBottom: "1px solid var(--line)" }}>
            <code className="strong">{o.key}</code> <span className="muted">= {JSON.stringify(o.value)}</span>
          </div>
        ))}
        {canEdit && (
          <form
            className="actions"
            style={{ marginTop: 12, flexWrap: "nowrap" }}
            onSubmit={(e) => {
              e.preventDefault();
              let v: unknown = custom.value;
              try {
                v = JSON.parse(custom.value);
              } catch {
                /* keep as string */
              }
              put(custom.key, v, "Setting saved");
            }}
          >
            <input className="input" placeholder="key e.g. app.minVersion" value={custom.key} onChange={(e) => setCustom({ ...custom, key: e.target.value })} required />
            <input className="input" placeholder='value (JSON or text)' value={custom.value} onChange={(e) => setCustom({ ...custom, value: e.target.value })} required />
            <button className="btn">Save</button>
          </form>
        )}
      </div>
      {toastNode}
    </div>
  );
}

