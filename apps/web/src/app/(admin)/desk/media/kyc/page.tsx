import { prisma } from "@/lib/prisma";
import { requirePage } from "@/lib/admin-guard";
import { Kpi, PageHeader, fmtNum } from "@/components/admin/ui";
import KycMediaFolders from "@/components/admin/KycMediaFolders";

export const metadata = { title: "KYC media" };
export const dynamic = "force-dynamic";

export default async function KycMediaPage() {
  const { canEdit } = await requirePage("media");
  const assets = await prisma.mediaAsset.findMany({
    where: { objectKey: { startsWith: "kyc/" } },
    select: { objectKey: true, uploadedBy: true },
  });
  const folderKeys = new Set<string>();
  for (const a of assets) {
    const fromKey = a.objectKey?.startsWith("kyc/") ? a.objectKey.slice(4).split("/")[0] : null;
    const uid = fromKey || a.uploadedBy;
    if (uid) folderKeys.add(uid);
  }

  return (
    <>
      <PageHeader
        title="KYC media"
        subtitle="Identity documents grouped by reporter application — open a folder to review or delete."
      />
      <div className="grid-kpi">
        <Kpi compact label="Applicants" value={fmtNum(folderKeys.size)} />
        <Kpi compact label="KYC files" value={fmtNum(assets.length)} />
      </div>
      <KycMediaFolders canEdit={canEdit} />
    </>
  );
}
