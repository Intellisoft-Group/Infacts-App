"use client";
import { useEffect, useRef, useState } from "react";
import { levelLabel } from "@/lib/location-labels";
import { call } from "./client";

export type LevelSearchHit = {
  id: string;
  name: string;
  level: string;
  path?: string;
  parentId?: string | null;
};

type Level = "STATE" | "DISTRICT" | "MANDAL" | "LOCALITY";

/** Module cache so STATE browse is fetched at most once per page load. */
let stateBrowseCache: LevelSearchHit[] | null = null;
let stateBrowseInflight: Promise<LevelSearchHit[]> | null = null;

async function loadStates(): Promise<LevelSearchHit[]> {
  if (stateBrowseCache) return stateBrowseCache;
  if (!stateBrowseInflight) {
    stateBrowseInflight = call<{ items: LevelSearchHit[] }>("GET", `/api/v1/locations?level=STATE`)
      .then((r) => {
        stateBrowseCache = r.items.filter((i) => i.level === "STATE" || !i.level);
        return stateBrowseCache;
      })
      .finally(() => {
        stateBrowseInflight = null;
      });
  }
  return stateBrowseInflight;
}

/** Put "{District} area" fallbacks after real LGD names. */
function sortHits(items: LevelSearchHit[]): LevelSearchHit[] {
  return [...items].sort((a, b) => {
    const af = a.name.toLowerCase().endsWith(" area") ? 1 : 0;
    const bf = b.name.toLowerCase().endsWith(" area") ? 1 : 0;
    if (af !== bf) return af - bf;
    return a.name.localeCompare(b.name);
  });
}

function filterLocal(items: LevelSearchHit[], term: string, level: Level): LevelSearchHit[] {
  const lower = term.toLowerCase();
  const filtered = !lower
    ? items.filter((i) => i.level === level || !i.level)
    : items.filter((i) => (i.level === level || !i.level) && i.name.toLowerCase().includes(lower));
  return sortHits(filtered).slice(0, level === "LOCALITY" ? 40 : 80);
}

/**
 * Typeahead for one cascade column (State / District / Mandal / Town/Village).
 * Child columns browse the full parent list on focus (so mandals aren't hidden behind typing).
 */
export function LocationLevelSearch({
  level,
  parentId,
  valueId,
  valueLabel,
  disabled,
  onPick,
  onClear,
  placeholder,
  emptyParentLabel,
  seed,
}: {
  level: Level;
  parentId?: string;
  valueId?: string;
  valueLabel?: string;
  disabled?: boolean;
  onPick: (hit: LevelSearchHit) => void;
  onClear: () => void;
  placeholder?: string;
  emptyParentLabel?: string;
  seed?: LevelSearchHit[];
}) {
  const needsParent = level !== "STATE";
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<LevelSearchHit[]>([]);
  const [browse, setBrowse] = useState<LevelSearchHit[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setQ("");
    setHits([]);
    setBrowse([]);
    setOpen(false);
  }, [parentId, level]);

  // Prefetch children under parent (districts / mandals / towns/villages) so focus shows the full list.
  useEffect(() => {
    if (needsParent && !parentId) return;
    if (level === "STATE") return;
    let alive = true;
    const ac = new AbortController();
    setBusy(true);
    void (async () => {
      try {
        const qs = new URLSearchParams({ parentId: parentId!, level });
        const r = await call<{ items: LevelSearchHit[] }>("GET", `/api/v1/locations?${qs}`, undefined, {
          signal: ac.signal,
        });
        if (!alive || ac.signal.aborted) return;
        const items = sortHits(r.items.filter((i) => i.level === level || !i.level));
        setBrowse(items);
      } catch (e) {
        if (ac.signal.aborted || (e instanceof DOMException && e.name === "AbortError")) return;
        if (alive) setBrowse([]);
      } finally {
        if (alive && !ac.signal.aborted) setBusy(false);
      }
    })();
    return () => {
      alive = false;
      ac.abort();
    };
  }, [parentId, level, needsParent]);

  useEffect(() => {
    if (needsParent && !parentId) return;
    const term = q.trim();

    // STATE: seed or cached browse, filter locally.
    if (level === "STATE") {
      const run = async () => {
        const items = seed && seed.length > 0 ? seed : await loadStates();
        setHits(filterLocal(items, term, "STATE"));
        setBusy(false);
      };
      if (term.length === 0) {
        void run();
        return;
      }
      setBusy(true);
      const t = setTimeout(() => void run(), 180);
      return () => clearTimeout(t);
    }

    // DISTRICT / MANDAL: filter the browsed child list (no 2-letter gate).
    if (level === "DISTRICT" || level === "MANDAL") {
      setHits(filterLocal(browse, term, level));
      return;
    }

    // LOCALITY: empty/short → browse page; 2+ letters → server search (large sets).
    if (term.length < 2) {
      setHits(filterLocal(browse, term, "LOCALITY"));
      return;
    }

    const ac = new AbortController();
    setBusy(true);
    const t = setTimeout(async () => {
      try {
        const qs = new URLSearchParams({ q: term, level: "LOCALITY", parentId: parentId! });
        const r = await call<{ items: LevelSearchHit[] }>("GET", `/api/v1/locations?${qs}`, undefined, {
          signal: ac.signal,
        });
        if (ac.signal.aborted) return;
        setHits(sortHits(r.items.filter((i) => i.level === "LOCALITY" || !i.level)));
      } catch (e) {
        if (ac.signal.aborted || (e instanceof DOMException && e.name === "AbortError")) return;
        setHits(filterLocal(browse, term, "LOCALITY"));
      } finally {
        if (!ac.signal.aborted) setBusy(false);
      }
    }, 280);
    return () => {
      clearTimeout(t);
      ac.abort();
    };
  }, [q, parentId, level, needsParent, seed, browse]);

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  if (needsParent && !parentId) {
    return (
      <select className="select" style={{ height: 44, width: "100%", fontSize: 16 }} disabled>
        <option>{emptyParentLabel || "Pick a parent first"}</option>
      </select>
    );
  }

  const defaultPlaceholder =
    level === "STATE"
      ? "Type or pick a state"
      : level === "DISTRICT"
        ? "Type or pick a district"
        : level === "MANDAL"
          ? busy && browse.length === 0
            ? "Loading mandals…"
            : "Type or pick a mandal"
          : busy && browse.length === 0
            ? "Loading towns/villages…"
            : browse.length === 0
              ? "No towns/villages here — try “District area” mandal or type to search"
              : `Type or pick a ${levelLabel("LOCALITY").toLowerCase()}`;

  function showList() {
    const next =
      level === "STATE"
        ? filterLocal(seed && seed.length ? seed : hits, q.trim(), "STATE")
        : filterLocal(browse.length ? browse : hits, q.trim(), level);
    if (level === "STATE" && seed && seed.length) {
      setHits(filterLocal(seed, q.trim(), "STATE"));
      setOpen(true);
      return;
    }
    if (browse.length) {
      setHits(filterLocal(browse, q.trim(), level));
      setOpen(true);
      return;
    }
    if (next.length) setOpen(true);
  }

  return (
    <div ref={box} className="location-level-search" style={{ position: "relative", zIndex: open ? 50 : "auto" }}>
      {valueId ? (
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <input
            className="input"
            style={{ height: 44, flex: 1, fontSize: 16 }}
            readOnly
            disabled={disabled}
            value={valueLabel || valueId}
          />
          <button type="button" className="btn sm" disabled={disabled} onClick={onClear}>
            Clear
          </button>
        </div>
      ) : (
        <input
          className="input"
          style={{ height: 44, fontSize: 16, width: "100%", boxSizing: "border-box" }}
          disabled={disabled}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
          onFocus={() => {
            showList();
            setOpen(true);
          }}
          placeholder={busy && hits.length === 0 ? "Loading…" : placeholder || defaultPlaceholder}
          aria-autocomplete="list"
          aria-expanded={open}
          inputMode="search"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
        />
      )}
      {open && !valueId && hits.length > 0 && (
        <ul
          role="listbox"
          className="location-level-search__list"
          style={{
            position: "absolute",
            zIndex: 60,
            left: 0,
            right: 0,
            top: "100%",
            margin: 0,
            padding: 0,
            listStyle: "none",
            maxHeight: "min(50vh, 320px)",
            overflow: "auto",
            WebkitOverflowScrolling: "touch",
            background: "var(--surface, #fff)",
            border: "1px solid var(--chip-border, #ddd)",
            borderRadius: 8,
            boxShadow: "0 8px 24px rgba(0,0,0,.08)",
          }}
        >
          {hits.map((h) => (
            <li key={h.id}>
              <button
                type="button"
                style={{
                  display: "block",
                  width: "100%",
                  textAlign: "left",
                  padding: "10px 12px",
                  border: 0,
                  background: "transparent",
                  cursor: "pointer",
                }}
                onClick={() => {
                  onPick(h);
                  setQ("");
                  setHits([]);
                  setOpen(false);
                }}
              >
                <span style={{ fontWeight: 600 }}>{h.name}</span>
                {h.path ? (
                  <span style={{ display: "block", fontSize: 12, color: "var(--grey-600, #666)" }}>{h.path}</span>
                ) : null}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
