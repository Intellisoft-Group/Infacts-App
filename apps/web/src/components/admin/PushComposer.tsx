"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { adminApi, call, useToast } from "./client";
import { fmtNum } from "./ui";
import { LogoMark } from "../Logo";

export type PushStory = { id: string; headline: string };
export type PushSent = { id: string; title: string; when: string };

const AUDIENCES: { id: string; label: string; ok: boolean }[] = [
  { id: "all", label: "Everyone", ok: true },
  { id: "district", label: "District followers", ok: false },
  { id: "topic", label: "Topic followers", ok: false },
  { id: "breaking", label: "Breaking subscribers", ok: false },
];

export default function PushComposer({ stories, readers, sent, canEdit }: { stories: PushStory[]; readers: number; sent: PushSent[]; canEdit: boolean }) {
  const router = useRouter();
  const { notify, toastNode } = useToast();
  const [storyId, setStoryId] = useState("");
  const [title, setTitle] = useState("");
  const [msg, setMsg] = useState("");
  const [when, setWhen] = useState<"now" | "later">("now");
  const [at, setAt] = useState("");
  const [busy, setBusy] = useState(false);
  const over = title.length > 50 || msg.length > 120;

  function pickStory(id: string) {
    setStoryId(id);
    const s = stories.find((x) => x.id === id);
    if (s && !title) setTitle(s.headline.slice(0, 50));
  }

  async function submit(mode: "send" | "draft") {
    if (!title.trim() || !msg.trim()) return notify("Add a title and a message", true);
    if (over) return notify("Title is 50 characters at most and the message 120", true);
    if (mode === "send" && when === "later" && !at) return notify("Pick a time to schedule", true);
    if (mode === "send" && when === "now" && !window.confirm("Send this notification to all readers now?")) return;
    setBusy(true);
    try {
      const r = await call<{ item: { id: string } }>("POST", adminApi("r/push"), {
        title: title.trim(),
        body: msg.trim(),
        storyId,
        audience: "all",
        scheduledAt: mode === "send" && when === "later" && at ? new Date(at).toISOString() : "",
      });
      if (mode === "send" && when === "now") await call("PATCH", adminApi(`r/push/${r.item.id}`), { action: "send" });
      notify(mode === "draft" ? "Draft saved" : when === "now" ? "Notification sent" : "Notification scheduled");
      setTitle("");
      setMsg("");
      setStoryId("");
      router.refresh();
    } catch (e) {
      notify((e as Error).message, true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="editor-grid">
      <section className="card acct-card editor-main" style={{ padding: 18, gap: 14 }}>
        <h2 style={{ fontSize: 16 }}>New notification</h2>
        <label className="field" style={{ marginBottom: 0 }}>
          <span className="label">Linked story</span>
          <select className="select" value={storyId} disabled={!canEdit} onChange={(e) => pickStory(e.target.value)}>
            <option value="">No story — general announcement</option>
            {stories.map((s) => (
              <option key={s.id} value={s.id}>
                {s.headline}
              </option>
            ))}
          </select>
        </label>
        <label className="field" style={{ marginBottom: 0 }}>
          <span className="label" style={{ display: "flex", justifyContent: "space-between" }}>
            <span>Title</span>
            <span className={`count${title.length > 50 ? " over" : ""}`}>{title.length} / 50</span>
          </span>
          <input className="input" value={title} disabled={!canEdit} onChange={(e) => setTitle(e.target.value)} placeholder="Water cut on Friday" />
        </label>
        <label className="field" style={{ marginBottom: 0 }}>
          <span className="label" style={{ display: "flex", justifyContent: "space-between" }}>
            <span>Message</span>
            <span className={`count${msg.length > 120 ? " over" : ""}`}>{msg.length} / 120</span>
          </span>
          <textarea className="textarea" rows={3} value={msg} disabled={!canEdit} onChange={(e) => setMsg(e.target.value)} placeholder="Supply to be suspended for repairs in parts of the town." />
        </label>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <span className="label" style={{ marginBottom: 0 }}>
            Send to
          </span>
          <div className="actions" style={{ gap: 8 }}>
            {AUDIENCES.map((a) => (
              <button
                key={a.id}
                type="button"
                className={`chip${a.id === "all" ? " on" : ""}`}
                aria-pressed={a.id === "all"}
                disabled={!a.ok}
                title={a.ok ? undefined : "Segmented sends need audience data that is not available yet"}
              >
                {a.label}
              </button>
            ))}
          </div>
          <div className="form-grid">
            <label className="field" style={{ marginBottom: 0 }}>
              <span className="label">When</span>
              <select className="select" value={when} disabled={!canEdit} onChange={(e) => setWhen(e.target.value as "now" | "later")}>
                <option value="now">Send now</option>
                <option value="later">Schedule</option>
              </select>
            </label>
            {when === "later" && (
              <label className="field" style={{ marginBottom: 0 }}>
                <span className="label">Send at</span>
                <input className="input" type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} />
              </label>
            )}
          </div>
          <span style={{ fontSize: 13, color: "var(--grey-700)" }}>
            Estimated reach: <b>{fmtNum(readers)}</b> readers
          </span>
        </div>
        {canEdit && (
          <div className="actions">
            <button className="btn primary" disabled={busy || over} onClick={() => submit("send")}>
              {busy ? "Working…" : when === "later" ? "Schedule notification" : "Send notification"}
            </button>
            <button className="btn" disabled={busy} onClick={() => submit("draft")}>
              Save draft
            </button>
          </div>
        )}
      </section>

      <aside className="editor-side" style={{ alignItems: "stretch" }}>
        <span style={{ fontSize: 13, fontWeight: 700, letterSpacing: "0.05em", color: "var(--grey-600)" }}>PREVIEW · LOCK SCREEN</span>
        <div style={{ background: "linear-gradient(160deg,#2B3040,#14161C)", borderRadius: 20, padding: "18px 16px 20px", display: "flex", flexDirection: "column", gap: 14 }}>
          <span style={{ color: "#fff", textAlign: "center", fontSize: 34, fontWeight: 300, fontFamily: "var(--font-space), sans-serif" }}>9:41</span>
          <div style={{ background: "rgba(255,255,255,0.92)", borderRadius: 16, padding: 12, display: "flex", gap: 10, alignItems: "flex-start" }}>
            <LogoMark size={36} />
            <span style={{ display: "flex", flexDirection: "column", gap: 1, minWidth: 0 }}>
              <span style={{ fontSize: 11.5, color: "var(--grey-600)", fontWeight: 600 }}>INFACTS · now</span>
              <span style={{ fontSize: 14, fontWeight: 700 }}>{title || "Notification title"}</span>
              <span style={{ fontSize: 13, color: "var(--slate)" }}>{msg || "Your message appears here."}</span>
            </span>
          </div>
        </div>
        <section className="card acct-card" style={{ gap: 8 }}>
          <span className="label" style={{ marginBottom: 0 }}>
            Sent today
          </span>
          {sent.length === 0 && <span className="muted small">Nothing sent yet today.</span>}
          {sent.map((s) => (
            <div key={s.id} className="acct-row" style={{ flexDirection: "column", alignItems: "flex-start", gap: 0 }}>
              <span style={{ fontWeight: 600 }}>{s.title}</span>
              <span className="muted small">{s.when}</span>
            </div>
          ))}
        </section>
      </aside>
      {toastNode}
    </div>
  );
}
