/**
 * Remove Bestavaripeta seed demo stories, seed reporter, placeholder essentials,
 * and known smoke leftovers. Does NOT wipe ingested news or brand media.
 *
 *   cd apps/web && npm run db:cleanup-demo
 *   cd apps/web && npm run db:cleanup-demo -- --apply
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const apply = process.argv.includes("--apply");

const DEMO_HEADLINES = [
  "Power restored in Bestavaripeta after overnight outage",
  "Water supply on alternate days for Ward 9 this week",
  "Mandi tomato prices rise for third straight day",
  "Zilla Parishad school in Bestavaripeta gets new classrooms",
  "Bestavaripeta–Komarolu road patchwork starts Monday",
  "Temple festival draws crowds to Bestavaripeta this weekend",
  "Gram panchayat posts watchman and clerk vacancies",
  "Free health camp at Bestavaripeta PHC on Sunday",
  "Inter-mandal cricket final set for Bestavaripeta ground",
  "Heat advisory for Bestavaripeta through Wednesday",
  "District hospital adds evening OPD for workers",
];

const SMOKE_HEADLINES = ["Test post", "Later", "Local"];

const ESSENTIAL_KINDS = ["power", "water", "mandi_tomato", "fuel_petrol", "weather"];

const SEED_REPORTER_PHONE = "+919888888888";
const SEED_CONTRIBUTOR_IDS = ["C-SEED01", "C-DEMO01"];
const SMOKE_ADVERTISER = "Infacts Smoke Ads";
const SMOKE_CAMPAIGN = "Smoke sponsored card";

async function main() {
  const editions = await prisma.storyEdition.findMany({
    where: {
      language: "en",
      headline: { in: [...DEMO_HEADLINES, ...SMOKE_HEADLINES] },
    },
    select: { storyId: true, headline: true },
  });

  const picsum = await prisma.story.findMany({
    where: { heroUrl: { contains: "picsum.photos" } },
    select: {
      id: true,
      heroUrl: true,
      editions: { where: { language: "en" }, select: { headline: true }, take: 1 },
    },
  });

  const storyIdSet = new Set<string>();
  for (const e of editions) storyIdSet.add(e.storyId);
  for (const s of picsum) storyIdSet.add(s.id);
  const storyIds = [...storyIdSet];

  const bestavaripeta = await prisma.location.findFirst({
    where: {
      OR: [{ id: "loc-bestavaripeta-town" }, { name: "Bestavaripeta", level: "LOCALITY" }],
    },
    select: { id: true },
  });

  const essentials = bestavaripeta
    ? await prisma.localEssential.findMany({
        where: { locationId: bestavaripeta.id, kind: { in: ESSENTIAL_KINDS } },
        select: { id: true, kind: true, title: true, value: true },
      })
    : [];

  const seedUsers = await prisma.user.findMany({
    where: {
      OR: [{ contributorId: { in: SEED_CONTRIBUTOR_IDS } }, { phone: SEED_REPORTER_PHONE }],
    },
    select: { id: true, name: true, phone: true, contributorId: true },
  });

  const smokeAdvertisers = await prisma.advertiser.findMany({
    where: { name: SMOKE_ADVERTISER },
    select: { id: true, name: true, email: true },
  });
  const smokeCampaigns = await prisma.campaign.findMany({
    where: {
      OR: [
        { name: SMOKE_CAMPAIGN },
        { advertiserId: { in: smokeAdvertisers.map((a) => a.id) } },
      ],
    },
    select: { id: true, name: true, advertiserId: true },
  });

  console.log(`[demo] stories matched by headline: ${editions.length}`);
  for (const e of editions) console.log(`  - ${e.headline} (${e.storyId})`);
  console.log(`[demo] stories with picsum hero: ${picsum.length}`);
  for (const s of picsum) {
    console.log(`  - ${s.editions[0]?.headline ?? "(no en)"} (${s.id})`);
  }
  console.log(`[demo] unique stories to delete: ${storyIds.length}`);
  console.log(`[demo] local essentials: ${essentials.length}`);
  for (const e of essentials) console.log(`  - ${e.kind}: ${e.title}=${e.value}`);
  console.log(`[demo] seed reporters: ${seedUsers.length}`);
  for (const u of seedUsers) console.log(`  - ${u.name} ${u.phone} ${u.contributorId}`);
  console.log(`[demo] smoke campaigns: ${smokeCampaigns.length}, advertisers: ${smokeAdvertisers.length}`);

  if (!apply) {
    console.log("Dry-run only. Re-run with --apply to delete these rows.");
    return;
  }

  if (storyIds.length) {
    await prisma.mediaAsset.deleteMany({ where: { storyId: { in: storyIds } } });
    await prisma.task.updateMany({ where: { storyId: { in: storyIds } }, data: { storyId: null } });
    await prisma.story.updateMany({ where: { id: { in: storyIds } }, data: { ingestItemId: null } });
    const deleted = await prisma.story.deleteMany({ where: { id: { in: storyIds } } });
    console.log(`[done] deleted stories=${deleted.count}`);
  }

  if (essentials.length) {
    const del = await prisma.localEssential.deleteMany({
      where: { id: { in: essentials.map((e) => e.id) } },
    });
    console.log(`[done] deleted localEssentials=${del.count}`);
  }

  if (smokeCampaigns.length) {
    const del = await prisma.campaign.deleteMany({
      where: { id: { in: smokeCampaigns.map((c) => c.id) } },
    });
    console.log(`[done] deleted smoke campaigns=${del.count}`);
  }
  if (smokeAdvertisers.length) {
    await prisma.invoice.deleteMany({
      where: { advertiserId: { in: smokeAdvertisers.map((a) => a.id) } },
    });
    const del = await prisma.advertiser.deleteMany({
      where: { id: { in: smokeAdvertisers.map((a) => a.id) } },
    });
    console.log(`[done] deleted smoke advertisers=${del.count}`);
  }

  for (const u of seedUsers) {
    await prisma.story.updateMany({ where: { authorId: u.id }, data: { authorId: null } });
    await prisma.task.updateMany({ where: { claimedById: u.id }, data: { claimedById: null } });
    await prisma.deskMessage.deleteMany({ where: { userId: u.id } });
    await prisma.user.delete({ where: { id: u.id } });
    console.log(`[done] deleted seed reporter ${u.id}`);
  }

  console.log("[done] cleanup-demo-content finished");
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
