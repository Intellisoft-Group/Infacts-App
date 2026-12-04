import Link from "next/link";
import { requirePage } from "@/lib/admin-guard";
import { PageHeader } from "@/components/admin/ui";
import AdLeadsPanel from "@/components/admin/AdLeadsPanel";

export const metadata = { title: "Ad leads" };
export const dynamic = "force-dynamic";

export default async function AdLeadsPage() {
  await requirePage("ads");
  return (
    <>
      <PageHeader title="Lead inbox" subtitle="Callback requests from lead-form ads in the Reader.">
        <Link className="btn" href="/desk/ads">
          Back to ads
        </Link>
      </PageHeader>
      <AdLeadsPanel />
    </>
  );
}
