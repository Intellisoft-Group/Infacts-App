/**
 * Ensure LIVE campaigns across in-feed formats serialize correctly into the feed,
 * and that impression / complete / lead metering works.
 * Usage: cd apps/web && npx tsx scripts/smoke-ads.ts
 */
import { prisma } from "../src/lib/prisma";
import { buildFeed } from "../src/lib/feed";
import { publishDueCampaigns, FEED_AD_FORMATS } from "../src/lib/campaigns";
import { serializeAd } from "../src/lib/serializers";
import {
  recordAdCompletedView,
  recordAdImpression,
  submitAdLead,
} from "../src/lib/ad-events";
import type { AdFormat } from "@prisma/client";

async function main() {
  const due = await publishDueCampaigns();
  console.log(`[smoke-ads] promoted SCHEDULED→LIVE: ${due}`);

  let advertiser = await prisma.advertiser.findFirst({
    where: { name: "Infacts Smoke Ads" },
  });
  if (!advertiser) {
    advertiser = await prisma.advertiser.create({
      data: { name: "Infacts Smoke Ads", email: "ads-smoke@infacts.net" },
    });
    console.log(`[smoke-ads] created advertiser ${advertiser.id}`);
  }

  const seeds: Array<{
    name: string;
    format: AdFormat;
    creative?: Record<string, unknown>;
    extra?: Record<string, unknown>;
  }> = [
    {
      name: "Smoke sponsored card",
      format: "SPONSORED_CARD",
      extra: { ctaUrl: "https://www.infacts.net", ctaLabel: "Shop now" },
    },
    {
      name: "Smoke video ad",
      format: "VIDEO",
      creative: { videoUrl: "https://cdn.infacts.net/smoke/ad.mp4", durationSec: 15 },
    },
    {
      name: "Smoke carousel ad",
      format: "CAROUSEL",
      creative: {
        tiles: [
          { title: "Silk saree", price: "₹2,499", url: "https://www.infacts.net/a" },
          { title: "Cotton kurta", price: "₹999", url: "https://www.infacts.net/b" },
        ],
      },
    },
    {
      name: "Smoke local business",
      format: "LOCAL_BUSINESS",
      creative: { phone: "+919876543210", whatsapp: "919876543210", mapsUrl: "https://maps.google.com" },
    },
    {
      name: "Smoke lead form",
      format: "LEAD_FORM",
      creative: { fields: ["name", "phone"], thankYou: "Smoke thanks" },
    },
  ];

  for (const s of seeds) {
    let campaign = await prisma.campaign.findFirst({
      where: { advertiserId: advertiser.id, name: s.name },
    });
    const base = {
      advertiserId: advertiser.id,
      name: s.name,
      format: s.format,
      status: "LIVE" as const,
      headline: `Smoke ${s.format}`,
      body: "Verify format payload.",
      imageUrl: "https://cdn.infacts.net/brand/infacts-brand-cover.webp",
      creative: s.creative ?? undefined,
      ...(s.extra ?? {}),
    };
    if (!campaign) {
      campaign = await prisma.campaign.create({ data: base });
      console.log(`[smoke-ads] created ${s.format} ${campaign.id}`);
    } else {
      campaign = await prisma.campaign.update({
        where: { id: campaign.id },
        data: base,
      });
      console.log(`[smoke-ads] refreshed ${s.format} ${campaign.id}`);
    }

    const payload = serializeAd({
      ...campaign,
      advertiser: { name: advertiser.name },
    });
    if ((payload.format ?? "").toUpperCase() !== s.format) {
      throw new Error(`serialize format mismatch ${payload.format} vs ${s.format}`);
    }
    if (s.format === "VIDEO" && !payload.videoUrl) throw new Error("VIDEO missing videoUrl");
    if (s.format === "CAROUSEL" && (!payload.tiles || payload.tiles.length < 2)) {
      throw new Error("CAROUSEL missing tiles");
    }
    if (s.format === "LOCAL_BUSINESS" && !payload.phone) throw new Error("LOCAL missing phone");
    if (s.format === "LEAD_FORM") {
      const lf = payload.leadFields as unknown;
      if (!Array.isArray(lf) || lf.length < 1) throw new Error("LEAD missing fields");
    }
  }

  console.log(`[smoke-ads] FEED_AD_FORMATS=${FEED_AD_FORMATS.join(",")}`);

  const before = await prisma.campaign.findFirst({
    where: { advertiserId: advertiser.id, name: "Smoke sponsored card" },
  });
  if (!before) throw new Error("missing smoke sponsored campaign");

  const servedBefore = before.served;
  const impressionsBefore = before.impressions;

  const feed = await buildFeed({ page: 1, pageSize: 12, language: "en" });
  const ads = feed.items.filter((i) => i.type === "ad");
  console.log(`[smoke-ads] feed items=${feed.items.length} ads=${ads.length} every=${feed.adEvery}`);

  if (ads.length === 0) {
    const stories = feed.items.filter((i) => i.type === "story").length;
    throw new Error(
      `No ads in feed (stories=${stories}). Need at least ${feed.adEvery} published stories so a slot fires.`,
    );
  }

  const first = ads[0];
  if (first.type !== "ad") throw new Error("unexpected");
  const payload = first.ad;
  if (!payload.sponsor) throw new Error("serializeAd missing sponsor");
  if (!payload.format) throw new Error("serializeAd missing format");
  console.log(
    `[smoke-ads] feed ad id=${payload.id} format=${payload.format} sponsor=${payload.sponsor}`,
  );

  const afterServe = await prisma.campaign.findUnique({
    where: { id: before.id },
    select: { served: true, impressions: true, clicks: true },
  });
  if ((afterServe?.served ?? 0) < servedBefore) {
    throw new Error(`served should not drop before=${servedBefore} after=${afterServe?.served}`);
  }
  // Feed insert must bump served, not impressions.
  if (ads.some((a) => a.type === "ad" && a.ad.id === before.id)) {
    if ((afterServe?.served ?? 0) <= servedBefore) {
      throw new Error(`expected served increment for sponsored card`);
    }
    if ((afterServe?.impressions ?? 0) !== impressionsBefore) {
      throw new Error(
        `feed must not bump impressions (before=${impressionsBefore} after=${afterServe?.impressions})`,
      );
    }
    console.log(`[smoke-ads] serve ok served=${afterServe?.served} impressions unchanged=${impressionsBefore}`);
  } else {
    console.log(`[smoke-ads] sponsored card not in this page — skip served assert (other formats ok)`);
  }

  const impressionOk = await recordAdImpression(before.id);
  if (!impressionOk) throw new Error("recordAdImpression failed");
  const afterImp = await prisma.campaign.findUnique({
    where: { id: before.id },
    select: { impressions: true },
  });
  if ((afterImp?.impressions ?? 0) !== impressionsBefore + 1) {
    throw new Error(`impression increment failed before=${impressionsBefore} after=${afterImp?.impressions}`);
  }
  console.log(`[smoke-ads] impression ok impressions=${afterImp?.impressions}`);

  await prisma.campaign.updateMany({ where: { id: before.id }, data: { clicks: { increment: 1 } } });
  const afterClick = await prisma.campaign.findUnique({ where: { id: before.id }, select: { clicks: true } });
  if ((afterClick?.clicks ?? 0) !== before.clicks + 1) {
    throw new Error(`click increment failed before=${before.clicks} after=${afterClick?.clicks}`);
  }
  console.log(`[smoke-ads] click ok clicks=${afterClick?.clicks}`);

  const video = await prisma.campaign.findFirst({
    where: { advertiserId: advertiser.id, name: "Smoke video ad" },
  });
  if (!video) throw new Error("missing video campaign");
  const cvBefore = video.completedViews;
  const completeOk = await recordAdCompletedView(video.id);
  if (!completeOk) throw new Error("recordAdCompletedView failed");
  const afterCv = await prisma.campaign.findUnique({
    where: { id: video.id },
    select: { completedViews: true },
  });
  if ((afterCv?.completedViews ?? 0) !== cvBefore + 1) {
    throw new Error(`completedViews failed before=${cvBefore} after=${afterCv?.completedViews}`);
  }
  console.log(`[smoke-ads] complete ok completedViews=${afterCv?.completedViews}`);

  const lead = await prisma.campaign.findFirst({
    where: { advertiserId: advertiser.id, name: "Smoke lead form" },
  });
  if (!lead) throw new Error("missing lead campaign");
  const leadsBefore = lead.leadsCount;
  const phone = `9${String(Date.now()).slice(-9)}`;
  const lead1 = await submitAdLead(lead.id, {
    name: "Smoke Tester",
    phone,
    consent: true,
  });
  if (!lead1.ok || lead1.duplicate) throw new Error("lead submit should create");
  const afterLead = await prisma.campaign.findUnique({
    where: { id: lead.id },
    select: { leadsCount: true, clicks: true },
  });
  if ((afterLead?.leadsCount ?? 0) !== leadsBefore + 1) {
    throw new Error(`leadsCount failed before=${leadsBefore} after=${afterLead?.leadsCount}`);
  }
  const lead2 = await submitAdLead(lead.id, {
    name: "Smoke Tester Again",
    phone,
    consent: true,
  });
  if (!lead2.duplicate) throw new Error("expected soft phone dedupe");
  const afterDedupe = await prisma.campaign.findUnique({
    where: { id: lead.id },
    select: { leadsCount: true },
  });
  if ((afterDedupe?.leadsCount ?? 0) !== leadsBefore + 1) {
    throw new Error("dedupe must not bump leadsCount");
  }
  console.log(`[smoke-ads] lead ok leadsCount=${afterDedupe?.leadsCount} dedupe=yes`);

  console.log("[smoke-ads] PASS");
}

main()
  .then(() => prisma.$disconnect())
  .then(() => process.exit(0))
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
