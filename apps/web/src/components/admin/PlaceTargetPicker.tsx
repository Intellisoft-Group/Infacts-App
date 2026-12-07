"use client";

import { useEffect, useState } from "react";
import { call } from "./client";

type PlaceHit = { id: string; name: string; level: string; path?: string };

/** Parse stored ad/push place target: `loc:<id>` or legacy free-text. */
export function parsePlaceTarget(raw: string | null | undefined): {
  locId: string | null;
  legacy: string;
} {
  const v = (raw || "").trim();
  if (v.startsWith("loc:")) {
    const id = v.slice(4).trim();
    return { locId: id || null, legacy: "" };
  }
  return { locId: null, legacy: v };
}

export function formatPlaceTarget(placeId: string | null): string {
  return placeId ? `loc:${placeId}` : "";
}

/**
 * Desk place search for ad geo (same loc: tree as push). Stores `loc:<id>` in the parent field.
 */
export default function PlaceTargetPicker({
  value,
  onChange,
  disabled,
  placeholder = "e.g. Guntur",
}: {
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
  placeholder?: string;
}) {
  const parsed = parsePlaceTarget(value);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<PlaceHit[]>([]);
  const [picked, setPicked] = useState<PlaceHit | null>(null);

  useEffect(() => {
    if (!parsed.locId) {
      setPicked(null);
      return;
    }
    if (picked?.id === parsed.locId) return;
    let cancelled = false;
    call<{ items: PlaceHit[] }>("GET", `/api/v1/locations?id=${encodeURIComponent(parsed.locId)}`)
      .then((r) => {
        if (cancelled) return;
        const hit = r.items?.[0];
        if (hit) setPicked(hit);
      })
      .catch(() => {
        if (!cancelled) setPicked({ id: parsed.locId!, name: parsed.locId!, level: "" });
      });
    return () => {
      cancelled = true;
    };
  }, [parsed.locId, picked?.id]);

  useEffect(() => {
    if (picked || q.trim().length < 2) {
      setHits([]);
      return;
    }
    let cancelled = false;
    const t = window.setTimeout(() => {
      call<{ items: PlaceHit[] }>(
        "GET",
        `/api/v1/locations?q=${encodeURIComponent(q.trim())}&level=DISTRICT`,
      )
        .then(async (r) => {
          let items = r.items || [];
          if (items.length < 3) {
            const all = await call<{ items: PlaceHit[] }>(
              "GET",
              `/api/v1/locations?q=${encodeURIComponent(q.trim())}`,
            );
            items = all.items || items;
          }
          if (!cancelled) setHits(items.slice(0, 12));
        })
        .catch(() => {
          if (!cancelled) setHits([]);
        });
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [q, picked]);

  if (picked) {
    return (
      <div className="actions" style={{ gap: 8, flexWrap: "wrap" }}>
        <span className="chip on">
          {picked.name}
          {picked.level ? <span className="muted"> · {picked.level}</span> : null}
        </span>
        {!disabled && (
          <button
            type="button"
            className="btn"
            onClick={() => {
              setPicked(null);
              setQ("");
              onChange("");
            }}
          >
            Clear
          </button>
        )}
      </div>
    );
  }

  return (
    <div style={{ position: "relative" }}>
      <input
        className="input"
        value={q || parsed.legacy}
        disabled={disabled}
        placeholder={placeholder}
        onChange={(e) => {
          setQ(e.target.value);
          // Clear legacy free-text once user starts searching for a place id.
          if (parsed.legacy) onChange("");
        }}
      />
      {hits.length > 0 && (
        <div
          className="card"
          style={{
            position: "absolute",
            zIndex: 8,
            left: 0,
            right: 0,
            top: "100%",
            marginTop: 4,
            maxHeight: 220,
            overflow: "auto",
            padding: 6,
          }}
        >
          {hits.map((h) => (
            <button
              key={h.id}
              type="button"
              className="btn"
              style={{ width: "100%", justifyContent: "flex-start", marginBottom: 4 }}
              onClick={() => {
                setPicked(h);
                setQ("");
                setHits([]);
                onChange(formatPlaceTarget(h.id));
              }}
            >
              {h.name}
              {h.level ? <span className="muted"> · {h.level}</span> : null}
            </button>
          ))}
        </div>
      )}
      {parsed.legacy ? (
        <span className="muted small" style={{ display: "block", marginTop: 6 }}>
          Legacy text target “{parsed.legacy}” — pick a place to use location-tree targeting.
        </span>
      ) : (
        <span className="muted small" style={{ display: "block", marginTop: 6 }}>
          Place + towns under it (same as push loc: targeting). Leave empty for all places.
        </span>
      )}
    </div>
  );
}
