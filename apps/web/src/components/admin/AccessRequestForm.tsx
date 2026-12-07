"use client";
import { useState } from "react";
import { call } from "./client";

/** "No access" card form (AccessStates · 1). */
export default function AccessRequestForm({ area, approver, defaultReason }: { area: string; approver: string; defaultReason: string }) {
  const [reason, setReason] = useState(defaultReason);
  const [duration, setDuration] = useState("View only · 1 day");
  const [state, setState] = useState<"idle" | "busy" | "sent" | "error">("idle");
  const [msg, setMsg] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setState("busy");
    try {
      await call("POST", "/api/v1/admin/access-requests", { area, reason, duration });
      setState("sent");
    } catch (err) {
      setMsg((err as Error).message);
      setState("error");
    }
  }

  if (state === "sent") {
    return <div className="alert ok">Request sent to {approver}. You will see the area in your menu once it is approved.</div>;
  }
  return (
    <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {state === "error" && <div className="alert">{msg}</div>}
      <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 12.5, fontWeight: 600 }}>
        Why do you need it?
        <input className="input" style={{ height: 40, borderRadius: 9, fontSize: 13.5 }} value={reason} onChange={(e) => setReason(e.target.value)} required />
      </label>
      <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 12.5, fontWeight: 600 }}>
        For how long?
        <select className="select" style={{ height: 40, borderRadius: 9, fontSize: 13.5 }} value={duration} onChange={(e) => setDuration(e.target.value)}>
          <option>View only · 1 day</option>
          <option>View only · 7 days</option>
          <option>Edit · during my shift</option>
          <option>Edit · 7 days</option>
        </select>
      </label>
      <button className="btn dark" style={{ height: 44, fontWeight: 700 }} disabled={state === "busy"}>
        {state === "busy" ? "Sending…" : `Request access from ${approver}`}
      </button>
    </form>
  );
}
