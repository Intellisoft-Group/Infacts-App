import { requirePage } from "@/lib/admin-guard";
import { getAdEveryN } from "@/lib/settings";
import { PageHeader } from "@/components/admin/ui";
import CampaignForm from "@/components/admin/CampaignForm";

export const metadata = { title: "New campaign" };
export const dynamic = "force-dynamic";

export default async function NewAdPage() {
  const { canEdit } = await requirePage("ads");
  if (!canEdit)
    return (
      <>
        <PageHeader title="New campaign" crumb={[{ label: "Ads & sponsored", href: "/admin/ads" }, { label: "New campaign" }]} />
        <div className="alert warn">You have view-only access to campaigns.</div>
      </>
    );
  return <CampaignForm every={await getAdEveryN()} />;
}
