import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requirePage } from "@/lib/admin-guard";
import { getAdEveryN, getSetting } from "@/lib/settings";
import { PageHeader } from "@/components/admin/ui";
import AdsConsole, { type FormatRow } from "@/components/admin/AdsConsole";
import CampaignManager from "@/components/admin/CampaignManager";

export const dynamic = "force-dynamic";

/** Only formats that ship in the Reader feed (Prisma AdFormat). */
const FORMATS: { id: string; name: string; where: string; db: string }[] = [
  { id: "sponsored_card", name: "Sponsored card", where: "In feed · image + CTA", db: "SPONSORED_CARD" },
  { id: "video", name: "Video ad", where: "In feed · opens video URL", db: "VIDEO" },
  { id: "carousel", name: "Carousel", where: "In feed · up to 6 products", db: "CAROUSEL" },
  { id: "local_business", name: "Local business", where: "In feed · Call / WhatsApp / Directions", db: "LOCAL_BUSINESS" },
  { id: "lead_form", name: "Lead form", where: "In feed · callback request with consent", db: "LEAD_FORM" },
];

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  const sp = await searchParams;
  return { title: sp.view === "review" ? "Creative review" : "Ads & sponsored" };
}

export default async function AdsPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const { canEdit } = await requirePage("ads");
  const sp = await searchParams;
  const review = sp.view === "review";

  if (review) {
    return (
      <>
        <PageHeader title="Creative review">
          <Link className="btn" href="/desk/ads">
            Back to ads
          </Link>
        </PageHeader>
        <p className="muted" style={{ margin: "0 0 16px", fontSize: 14, maxWidth: 520 }}>
          Approve or reject ad creatives waiting for desk review. Feed settings and live campaigns stay under Ads &amp;
          sponsored.
        </p>
        <CampaignManager key="review" canEdit={canEdit} reviewOnly />
      </>
    );
  }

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
    live: liveBy[f.db] ?? 0,
    feedReady: true,
  }));

  const leadCount = await prisma.adLead.count();

  return (
    <>
      <PageHeader title="Ads & sponsored">
        <Link className="btn" href="/desk/ads/leads">
          Lead inbox{leadCount ? ` (${leadCount})` : ""}
        </Link>
        {canEdit && (
          <Link className="btn primary" href="/desk/ads/new">
            + New campaign
          </Link>
        )}
      </PageHeader>
      <AdsConsole canEdit={canEdit} every={every} maxPerDay={maxPerDay} formats={formats} enabled={enabled} />
      <CampaignManager key="all" canEdit={canEdit} />
    </>
  );
}
