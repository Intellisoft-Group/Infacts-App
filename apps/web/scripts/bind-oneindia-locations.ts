/**
 * Bind OneIndia state/city desk feeds to Infacts Location rows (idempotent).
 * Run after `npm run db:import-india` so STATE/DISTRICT/LOCALITY names exist.
 *
 *   cd apps/web && npx tsx scripts/bind-oneindia-locations.ts
 */
import { PrismaClient, Reach } from "@prisma/client";
import { normalizePlaceKey } from "../src/lib/locations";

const prisma = new PrismaClient();

/** Feed display name → preferred Location lookup names (English). */
const FEED_PLACE_ALIASES: Record<string, string[]> = {
  Bihar: ["Bihar"],
  Delhi: ["Delhi", "National Capital Territory of Delhi", "NCT"],
  "Uttar Pradesh": ["Uttar Pradesh"],
  Rajasthan: ["Rajasthan"],
  Haryana: ["Haryana"],
  "Himachal Pradesh": ["Himachal Pradesh"],
  Maharashtra: ["Maharashtra"],
  Punjab: ["Punjab"],
  Jharkhand: ["Jharkhand"],
  "Jammu & Kashmir": ["Jammu and Kashmir", "Jammu & Kashmir"],
  Gujarat: ["Gujarat"],
  Varanasi: ["Varanasi"],
  Chennai: ["Chennai", "Chennai District"],
  Weather: ["Tamil Nadu"],
  City: [], // skip generic
};

async function findLocation(aliases: string[]) {
  const locs = await prisma.location.findMany({
    where: {
      level: { in: ["STATE", "DISTRICT", "LOCALITY"] },
      OR: aliases.flatMap((a) => [
        { name: { equals: a, mode: "insensitive" as const } },
        { name: { contains: a, mode: "insensitive" as const } },
      ]),
    },
    select: { id: true, name: true, level: true },
    take: 40,
  });
  if (!locs.length) return null;

  const keys = aliases.map((a) => normalizePlaceKey(a)).filter(Boolean);
  const exact = locs.find((l) => keys.includes(normalizePlaceKey(l.name)));
  if (exact) return exact;

  const levelRank = (level: string) =>
    level === "STATE" ? 0 : level === "DISTRICT" ? 1 : level === "MANDAL" ? 2 : level === "LOCALITY" ? 3 : 4;
  return [...locs].sort((a, b) => levelRank(a.level) - levelRank(b.level) || a.name.localeCompare(b.name))[0] ?? null;
}

async function main() {
  const feeds = await prisma.sourceFeed.findMany({
    where: {
      publisher: { name: "OneIndia" },
      OR: [{ reach: Reach.STATE }, { name: { in: Object.keys(FEED_PLACE_ALIASES) } }],
    },
    select: { id: true, name: true, reach: true, locationId: true, feedUrl: true },
  });

  let bound = 0;
  let skipped = 0;
  for (const feed of feeds) {
    const aliases = FEED_PLACE_ALIASES[feed.name];
    if (aliases === undefined) {
      skipped++;
      continue;
    }
    if (!aliases.length) {
      console.log(`[skip] ${feed.name} — no place mapping`);
      skipped++;
      continue;
    }
    const loc = await findLocation(aliases);
    if (!loc) {
      console.log(`[miss] ${feed.name} — no Location for ${aliases.join(" / ")} (import India places first)`);
      skipped++;
      continue;
    }
    const reach = loc.level === "STATE" ? Reach.STATE : loc.level === "DISTRICT" ? Reach.DISTRICT : Reach.LOCAL;
    await prisma.sourceFeed.update({
      where: { id: feed.id },
      data: { locationId: loc.id, reach },
    });
    console.log(`[bind] ${feed.name.padEnd(22)} → ${loc.name} (${loc.level}) ${loc.id}`);
    bound++;
  }
  console.log(`Done. bound=${bound} skipped=${skipped}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
