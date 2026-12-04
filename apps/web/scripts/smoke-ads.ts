/**
 * Ensure LIVE campaigns across in-feed formats serialize correctly into the feed.
 * Usage: cd apps/web && npx tsx scripts/smoke-ads.ts
 */
import { prisma } from "../src/lib/prisma";
import { buildFeed } from "../src/lib/feed";
import { publishDueCampaigns, FEED_AD_FORMATS } from "../src/lib/campaigns";
import { serializeAd } from "../src/lib/serializers";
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
    if (s.format === "LEAD_FORM" && !payload.leadFields?.length) throw new Error("LEAD missing fields");
  }

  console.log(`[smoke-ads] FEED_AD_FORMATS=${FEED_AD_FORMATS.join(",")}`);

  const before = await prisma.campaign.findFirst({
    where: { advertiserId: advertiser.id, name: "Smoke sponsored card" },
  });
  const feed = await buildFeed({ page: 1, pageSize: 12, language: "en" });
  const ads = feed.items.filter((i) => i.type === "ad");
  console.log(`[smoke-ads] feed items=${feed.items.length} ads=${ads.length} every=${feed.adEvery}`);

  if (ads.length === 0) {
    const stories = feed.items.filter((i) => i.type === "story").length;
    throw new Error(
      `No ads in feed (stories=${stories}). Need at least ${feed.adEvery} published stories so a slot fires.`
    );
  }

  const first = ads[0];
  if (first.type !== "ad") throw new Error("unexpected");
  const payload = first.ad;
  if (!payload.sponsor) throw new Error("serializeAd missing sponsor");
  if (!payload.format) throw new Error("serializeAd missing format");
  console.log(
    `[smoke-ads] feed ad id=${payload.id} format=${payload.format} sponsor=${payload.sponsor}`
  );

  if (before) {
    await prisma.campaign.updateMany({ where: { id: before.id }, data: { clicks: { increment: 1 } } });
    const after = await prisma.campaign.findUnique({ where: { id: before.id }, select: { clicks: true } });
    if ((after?.clicks ?? 0) !== before.clicks + 1) {
      throw new Error(`click increment failed before=${before.clicks} after=${after?.clicks}`);
    }
    console.log(`[smoke-ads] click ok clicks=${after?.clicks}`);
  }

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
