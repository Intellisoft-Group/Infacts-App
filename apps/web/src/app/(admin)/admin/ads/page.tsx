import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requirePage } from "@/lib/admin-guard";
import { getAdEveryN, getSetting } from "@/lib/settings";
import { PageHeader } from "@/components/admin/ui";
import AdsConsole, { type FormatRow } from "@/components/admin/AdsConsole";
import CampaignManager from "@/components/admin/CampaignManager";

export const metadata = { title: "Ads & sponsored" };
export const dynamic = "force-dynamic";

const FORMATS: { id: string; name: string; where: string; db?: string }[] = [
  { id: "sponsored_card", name: "Sponsored card", where: "In feed · image + CTA", db: "SPONSORED_CARD" },
  { id: "video", name: "Video ad", where: "In feed · 6–30 s", db: "VIDEO" },
  { id: "carousel", name: "Carousel", where: "In feed · up to 6 products", db: "CAROUSEL" },
  { id: "local_business", name: "Local business", where: "In feed · Call / WhatsApp / Directions", db: "LOCAL_BUSINESS" },
  { id: "lead_form", name: "Lead form", where: "In feed · callback request with consent", db: "LEAD_FORM" },
  { id: "splash", name: "Splash takeover", where: "App open · 1.5 s, once a day" },
  { id: "breaking_strip", name: "Breaking strip sponsor", where: "“Powered by” on breaking cards" },
  { id: "sponsored_push", name: "Sponsored push", where: "Max 1 a day, opted-in readers" },
];

export default async function AdsPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const { canEdit } = await requirePage("ads");
  const sp = await searchParams;
  const review = sp.view === "review";
  const [every, maxPerDay, enabled, live] = await Promise.all([
    getAdEveryN(),
    getSetting<number>("ads.maxPerReaderPerDay", 30),
    getSetting<Record<string, boolean>>("ads.formats", {}),
    prisma.campaign.groupBy({ by: ["format"], where: { status: "LIVE" }, _count: { _all: true } }),
  ]);
  const liveBy = Object.fromEntries(live.map((l) => [l.format, l._count._all]));
  const formats: FormatRow[] = FORMATS.map((f) => ({
    id: f.id,
    name: f.name,
    where: f.where,
    live: f.db ? liveBy[f.db] ?? 0 : null,
    feedReady: f.id === "sponsored_card",
  }));

  return (
    <>
      <PageHeader title="Ads & sponsored">
        {review && (
          <Link className="btn" href="/admin/ads">
            Showing creative review · show all
          </Link>
        )}
        {canEdit && (
          <Link className="btn primary" href="/admin/ads/new">
            + New campaign
          </Link>
        )}
      </PageHeader>
      <AdsConsole canEdit={canEdit} every={every} maxPerDay={maxPerDay} formats={formats} enabled={enabled} />
      <CampaignManager key={review ? "review" : "all"} canEdit={canEdit} initialStatus={review ? "IN_REVIEW" : undefined} />
    </>
  );
}
