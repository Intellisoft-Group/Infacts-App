/**
 * Merge spelling-variant LOCALITY rows (same parent or same district) into one canonical town/village.
 *
 * Usage:
 *   npx tsx scripts/dedupe-towns.ts          # dry-run
 *   npx tsx scripts/dedupe-towns.ts --apply  # write changes
 */
import { PrismaClient } from "@prisma/client";
import {
  isNearPlaceName,
  normalizePlaceKey,
  preferTownDisplayName,
} from "../src/lib/locations";

const prisma = new PrismaClient();
const apply = process.argv.includes("--apply");

type Town = {
  id: string;
  name: string;
  parentId: string | null;
  externalCode: string | null;
  districtId: string | null;
};

function pickCanonical(cluster: Town[]): Town {
  const withCode = cluster.filter((t) => t.externalCode);
  const pool = withCode.length ? withCode : cluster;
  return pool.reduce((best, t) => {
    const prefer = preferTownDisplayName(t.name, best.name);
    return prefer === t.name ? t : best;
  });
}

function clusterTowns(towns: Town[]): Town[][] {
  const byKey = new Map<string, Town[]>();
  const noKey: Town[] = [];
  for (const t of towns) {
    const key = normalizePlaceKey(t.name);
    if (!key) {
      noKey.push(t);
      continue;
    }
    const list = byKey.get(key) ?? [];
    list.push(t);
    byKey.set(key, list);
  }

  const keys = [...byKey.keys()];
  const parent = keys.map((_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]!]!;
      i = parent[i]!;
    }
    return i;
  };
  const unite = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };

  for (let i = 0; i < keys.length; i++) {
    for (let j = i + 1; j < keys.length; j++) {
      if (isNearPlaceName(keys[i]!, keys[j]!)) unite(i, j);
    }
  }

  const groups = new Map<number, Town[]>();
  for (let i = 0; i < keys.length; i++) {
    const root = find(i);
    const list = groups.get(root) ?? [];
    list.push(...(byKey.get(keys[i]!) ?? []));
    groups.set(root, list);
  }

  const out = [...groups.values()];
  for (const t of noKey) out.push([t]);
  return out;
}

async function mergeCluster(canonical: Town, dups: Town[], displayName: string) {
  const dupIds = dups.map((d) => d.id);
  if (displayName !== canonical.name) {
    await prisma.location.update({
      where: { id: canonical.id },
      data: { name: displayName },
    });
  }
  await prisma.location.updateMany({
    where: { id: { in: dupIds }, externalCode: { not: null } },
    data: { externalCode: null },
  });
  await prisma.user.updateMany({
    where: { locationId: { in: dupIds } },
    data: { locationId: canonical.id },
  });
  await prisma.story.updateMany({
    where: { locationId: { in: dupIds } },
    data: { locationId: canonical.id },
  });
  await prisma.localEssential.updateMany({
    where: { locationId: { in: dupIds } },
    data: { locationId: canonical.id },
  });
  await prisma.task.updateMany({
    where: { locationId: { in: dupIds } },
    data: { locationId: canonical.id },
  });
  await prisma.location.updateMany({
    where: { parentId: { in: dupIds } },
    data: { parentId: canonical.id },
  });
  await prisma.location.deleteMany({ where: { id: { in: dupIds } } });
}

async function forceBestavaripeta() {
  const rows = await prisma.location.findMany({
    where: {
      level: "LOCALITY",
      OR: [
        { name: { contains: "Bestavari", mode: "insensitive" } },
        { name: { contains: "Bestavara", mode: "insensitive" } },
      ],
    },
    select: { id: true, name: true, parentId: true, externalCode: true },
  });
  const near = rows.filter((r) =>
    isNearPlaceName(normalizePlaceKey(r.name), normalizePlaceKey("Bestavaripeta"))
  );
  if (near.length < 2) return 0;
  const preferred =
    near.find((r) => /^Bestavaripeta$/i.test(r.name)) ??
    near.reduce((b, t) => (preferTownDisplayName(t.name, b.name) === t.name ? t : b));
  const dups = near.filter((r) => r.id !== preferred.id);
  if (!dups.length) return 0;
  if (apply) {
    await mergeCluster(
      { ...preferred, districtId: null },
      dups.map((d) => ({ ...d, districtId: null })),
      "Bestavaripeta"
    );
  }
  console.log(
    `[dedupe-towns] Bestavaripeta force-merge: keep ${preferred.id} drop ${dups.length}`
  );
  return dups.length;
}

async function main() {
  const raw = await prisma.location.findMany({
    where: { level: "LOCALITY" },
    select: {
      id: true,
      name: true,
      parentId: true,
      externalCode: true,
      parent: {
        select: {
          id: true,
          level: true,
          parent: { select: { id: true, level: true, parent: { select: { id: true, level: true } } } },
        },
      },
    },
  });

  const towns: Town[] = raw.map((t) => {
    let districtId: string | null = null;
    let p = t.parent as { id: string; level: string; parent?: unknown } | null;
    while (p) {
      if (p.level === "DISTRICT") {
        districtId = p.id;
        break;
      }
      p = p.parent as typeof p;
    }
    return {
      id: t.id,
      name: t.name,
      parentId: t.parentId,
      externalCode: t.externalCode,
      districtId: districtId ?? t.parentId,
    };
  });

  const byScope = new Map<string, Town[]>();
  for (const t of towns) {
    const scope = t.districtId ?? t.parentId ?? "__root__";
    const list = byScope.get(scope) ?? [];
    list.push(t);
    byScope.set(scope, list);
  }

  let clusterCount = 0;
  let duplicateCount = 0;
  let applied = 0;
  const sample: string[] = [];

  for (const [, group] of byScope) {
    if (group.length < 2) continue;
    // Exact-key only for huge scopes to avoid O(n²) blowups.
    const exactOnly = group.length > 1200;
    const clusters = exactOnly
      ? (() => {
          const m = new Map<string, Town[]>();
          for (const t of group) {
            const k = normalizePlaceKey(t.name) || t.id;
            const list = m.get(k) ?? [];
            list.push(t);
            m.set(k, list);
          }
          return [...m.values()];
        })()
      : clusterTowns(group);

    for (const cluster of clusters) {
      if (cluster.length < 2) continue;
      clusterCount++;
      const canonical = pickCanonical(cluster);
      const dups = cluster.filter((t) => t.id !== canonical.id);
      duplicateCount += dups.length;

      let displayName = canonical.name;
      for (const d of dups) {
        displayName = preferTownDisplayName(displayName, d.name);
      }

      if (sample.length < 40) {
        for (const d of dups) {
          if (sample.length >= 40) break;
          sample.push(`keep "${displayName}" ← drop "${d.name}"`);
        }
      }

      if (apply) {
        await mergeCluster(canonical, dups, displayName);
        applied += dups.length;
        if (applied % 2000 === 0) {
          console.log(`[dedupe-towns] applied ${applied}/${duplicateCount}…`);
        }
      }
    }
  }

  const forced = await forceBestavaripeta();
  duplicateCount += forced;
  if (apply) applied += forced;

  console.log(
    `[dedupe-towns] ${apply ? "APPLY" : "DRY-RUN"} — towns=${towns.length} clusters=${clusterCount} duplicates=${duplicateCount}` +
      (apply ? ` deleted=${applied}` : "")
  );
  for (const line of sample) console.log(`  ${line}`);
  if (duplicateCount > sample.length) console.log(`  … and more`);
  if (!apply && duplicateCount) {
    console.log("Re-run with --apply to write merges.");
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
