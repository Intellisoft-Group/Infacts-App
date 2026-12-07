"use client";

import { useCallback, useEffect, useState } from "react";
import { timeAgo } from "@/lib/time-ago";
import { call, useToast } from "./client";
import { fmtNum } from "./ui";

type LeadRow = {
  id: string;
  payload: unknown;
  createdAt: string;
  campaign: { id: string; name: string; format: string; status: string } | null;
};

function payloadPreview(p: unknown) {
  const obj = p && typeof p === "object" && !Array.isArray(p) ? (p as Record<string, unknown>) : {};
  const parts = Object.entries(obj)
    .filter(([k]) => k !== "consent")
    .map(([k, v]) => `${k}: ${String(v ?? "")}`);
  return parts.join(" · ") || "—";
}

export default function AdLeadsPanel() {
  const { notify, toastNode } = useToast();
  const [items, setItems] = useState<LeadRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await call<{ items: LeadRow[]; total: number }>("GET", "/api/v1/admin/ad-leads?limit=100");
      setItems(r.items);
      setTotal(r.total);
    } catch (e) {
      notify((e as Error).message, true);
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    load();
  }, [load]);

  function exportCsv() {
    const header = ["createdAt", "campaign", "payload"];
    const lines = [header.join(",")];
    for (const row of items) {
      const payload = JSON.stringify(row.payload ?? {}).replace(/"/g, '""');
      const camp = (row.campaign?.name || row.campaign?.id || "").replace(/"/g, '""');
      lines.push(`"${row.createdAt}","${camp}","${payload}"`);
    }
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ad-leads-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="card" style={{ padding: 0, overflow: "hidden" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "14px 16px", borderBottom: "1px solid var(--line)" }}>
        <strong style={{ fontSize: 15 }}>{fmtNum(total)} leads</strong>
        <span className="muted small" style={{ marginLeft: "auto" }}>
          {loading ? "Loading…" : "Newest first"}
        </span>
        <button type="button" className="btn sm" disabled={!items.length} onClick={exportCsv}>
          Export CSV
        </button>
      </div>
      {items.length === 0 && !loading ? (
        <div className="media-empty">
          <strong>No leads yet</strong>
          <p className="muted">When readers submit a lead-form ad, rows appear here.</p>
        </div>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table className="table" style={{ width: "100%", fontSize: 13 }}>
            <thead>
              <tr>
                <th style={{ textAlign: "left", padding: "10px 14px" }}>When</th>
                <th style={{ textAlign: "left", padding: "10px 14px" }}>Campaign</th>
                <th style={{ textAlign: "left", padding: "10px 14px" }}>Details</th>
              </tr>
            </thead>
            <tbody>
              {items.map((row) => (
                <tr key={row.id} style={{ borderTop: "1px solid var(--line)" }}>
                  <td style={{ padding: "10px 14px", whiteSpace: "nowrap", color: "var(--grey-600)" }}>
                    {timeAgo(row.createdAt)}
                  </td>
                  <td style={{ padding: "10px 14px" }}>
                    <div style={{ fontWeight: 650 }}>{row.campaign?.name || "—"}</div>
                    <div className="muted small">{row.campaign?.status}</div>
                  </td>
                  <td style={{ padding: "10px 14px", wordBreak: "break-word" }}>{payloadPreview(row.payload)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {toastNode}
    </section>
  );
}
