import { notFound } from "next/navigation";
import { requirePage } from "@/lib/admin-guard";
import { prisma } from "@/lib/prisma";
import { getAdEveryN } from "@/lib/settings";
import { PageHeader } from "@/components/admin/ui";
import CampaignEditForm from "@/components/admin/CampaignEditForm";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const row = await prisma.campaign.findUnique({ where: { id }, select: { name: true } });
  return { title: row?.name ? `Edit · ${row.name}` : "Edit campaign" };
}

export default async function EditAdPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { canEdit } = await requirePage("ads");
  const campaign = await prisma.campaign.findUnique({
    where: { id },
    include: { advertiser: { select: { id: true, name: true } } },
  });
  if (!campaign) notFound();

  if (!canEdit) {
    return (
      <>
        <PageHeader
          title={campaign.name}
          crumb={[
            { label: "Ads & sponsored", href: "/desk/ads" },
            { label: campaign.name },
          ]}
        />
        <div className="alert warn">You have view-only access to campaigns.</div>
      </>
    );
  }

  const row = {
    ...campaign,
    startAt: campaign.startAt?.toISOString() ?? null,
    endAt: campaign.endAt?.toISOString() ?? null,
    createdAt: campaign.createdAt.toISOString(),
    updatedAt: campaign.updatedAt.toISOString(),
  };

  return <CampaignEditForm row={row} every={await getAdEveryN()} />;
}
