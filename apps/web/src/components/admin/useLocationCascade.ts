"use client";
import { useCallback, useMemo, useState } from "react";

export type CascadeLocation = { id: string; name: string; level: string; parentId?: string | null; parentName?: string | null };

/**
 * News cascade: State → District → Mandal → Town/Village (LOCALITY).
 * Desks pick via LocationLevelSearch; this hook only derives the selected chain
 * and keeps picked nodes in a local pool (no browse prefetch).
 * PINCODE is never part of this cascade (search-only).
 */
export function useLocationCascade(initial: CascadeLocation[], value: string) {
  const [pool, setPool] = useState<CascadeLocation[]>(initial);

  const byId = useMemo(() => new Map(pool.map((l) => [l.id, l])), [pool]);

  const chain = useMemo(() => {
    const out: CascadeLocation[] = [];
    let c = value ? byId.get(value) : undefined;
    while (c) {
      out.unshift(c);
      c = c.parentId ? byId.get(c.parentId) : undefined;
    }
    return out;
  }, [value, byId]);

  const stateSel = chain.find((c) => c.level === "STATE");
  const districtSel = chain.find((c) => c.level === "DISTRICT");
  const mandalSel = chain.find((c) => c.level === "MANDAL");
  const townSel = chain.find((c) => c.level === "LOCALITY");

  /** Hits from typeahead are merged so the chain can resolve after pick. */
  const remember = useCallback((loc: CascadeLocation) => {
    setPool((p) => (p.some((x) => x.id === loc.id) ? p : [...p, loc]));
  }, []);

  /** Towns/villages are children of the selected mandal only. */
  const townParentId = mandalSel?.id;

  const states = useMemo(
    () => pool.filter((l) => l.level === "STATE").sort((a, b) => a.name.localeCompare(b.name)),
    [pool],
  );

  return {
    pool,
    byId,
    chain,
    stateSel,
    districtSel,
    mandalSel,
    townSel,
    townParentId,
    /** Seed for STATE typeahead (all states already loaded on desk pages). */
    states,
    remember,
  };
}
