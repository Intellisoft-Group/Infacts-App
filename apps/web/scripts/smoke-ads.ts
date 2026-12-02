/**
 * Ensure one LIVE SPONSORED_CARD exists, then verify feed embeds type=ad with sponsor + ctaUrl.
 * Usage: cd apps/web && npx tsx scripts/smoke-ads.ts
 */
import { prisma } from "../src/lib/prisma";
import { buildFeed } from "../src/lib/feed";
import { publishDueCampaigns } from "../src/lib/campaigns";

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

  let campaign = await prisma.campaign.findFirst({
    where: { advertiserId: advertiser.id, name: "Smoke sponsored card" },
  });
  if (!campaign) {
    campaign = await prisma.campaign.create({
      data: {
        advertiserId: advertiser.id,
        name: "Smoke sponsored card",
        format: "SPONSORED_CARD",
        status: "LIVE",
        headline: "Smoke test: festive sale",
        body: "Verify CTA opens and clicks increment.",
        imageUrl: "https://cdn.infacts.net/brand/infacts-brand-cover.webp",
        ctaUrl: "https://www.infacts.net",
        ctaLabel: "Shop now",
      },
    });
    console.log(`[smoke-ads] created campaign ${campaign.id}`);
  } else if (campaign.status !== "LIVE") {
    campaign = await prisma.campaign.update({
      where: { id: campaign.id },
      data: { status: "LIVE", format: "SPONSORED_CARD" },
    });
    console.log(`[smoke-ads] set campaign LIVE ${campaign.id}`);
  } else {
    console.log(`[smoke-ads] using campaign ${campaign.id}`);
  }

  const before = campaign.clicks;
  const feed = await buildFeed({ page: 1, pageSize: 12, language: "en" });
  const ads = feed.items.filter((i) => i.type === "ad");
  console.log(`[smoke-ads] feed stories+ads page items=${feed.items.length} ads=${ads.length} every=${feed.adEvery}`);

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
  if (!payload.ctaUrl) throw new Error("serializeAd missing ctaUrl");
  if ((payload.format ?? "").toUpperCase() !== "SPONSORED_CARD") {
    throw new Error(`unexpected format ${payload.format}`);
  }
  console.log(
    `[smoke-ads] ok ad id=${payload.id} sponsor=${payload.sponsor} cta=${payload.ctaUrl} clicks_before=${before}`
  );

  await prisma.campaign.updateMany({ where: { id: payload.id }, data: { clicks: { increment: 1 } } });
  const after = await prisma.campaign.findUnique({ where: { id: payload.id }, select: { clicks: true } });
  if ((after?.clicks ?? 0) !== before + 1) {
    throw new Error(`click increment failed before=${before} after=${after?.clicks}`);
  }
  console.log(`[smoke-ads] click ok clicks=${after?.clicks}`);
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
