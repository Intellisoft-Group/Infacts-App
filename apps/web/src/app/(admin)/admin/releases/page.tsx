import { prisma } from "@/lib/prisma";
import { requirePage } from "@/lib/admin-guard";
import { Kpi, PageHeader, fmtNum } from "@/components/admin/ui";
import ResourceManager from "@/components/admin/ResourceManager";

export const metadata = { title: "App releases" };
export const dynamic = "force-dynamic";

const PLATFORMS = [
  { value: "android", label: "Android" },
  { value: "ios", label: "iOS" },
  { value: "web", label: "Web" },
];

export default async function ReleasesPage() {
  const { canEdit } = await requirePage("settings");
  const [total, forced, byPlatform] = await Promise.all([
    prisma.appRelease.count(),
    prisma.appRelease.count({ where: { forceUpdate: true } }),
    prisma.appRelease.groupBy({ by: ["platform"], _count: { _all: true } }),
  ]);
  const n = (p: string) => byPlatform.find((c) => c.platform === p)?._count._all ?? 0;
  return (
    <>
      <PageHeader title="App releases" />
      <div className="grid-kpi">
        <Kpi compact label="Releases" value={fmtNum(total)} />
        <Kpi compact label="Force update" value={fmtNum(forced)} alert={forced > 0} />
        <Kpi compact label="Android" value={fmtNum(n("android"))} />
        <Kpi compact label="iOS / Web" value={`${fmtNum(n("ios"))} / ${fmtNum(n("web"))}`} />
      </div>
      <ResourceManager
        resource="releases"
        title="Releases"
        canEdit={canEdit}
        createLabel="New release"
        emptyText="No app releases yet"
        columns={[
          { key: "platform", label: "Platform", type: "chip" },
          { key: "version", label: "Version", type: "strong" },
          { key: "buildNumber", label: "Build", type: "num" },
          { key: "forceUpdate", label: "Force", type: "bool" },
          { key: "storeUrl", label: "Store", type: "link" },
          { key: "publishedAt", label: "Published", type: "date" },
        ]}
        fields={[
          { key: "platform", label: "Platform", type: "select", required: true, options: PLATFORMS, default: "android" },
          { key: "version", label: "Version", required: true, help: "e.g. 1.0.1" },
          { key: "buildNumber", label: "Build number", type: "number", required: true },
          { key: "storeUrl", label: "Store URL", type: "url", full: true },
          { key: "notes", label: "Release notes", type: "textarea" },
          { key: "forceUpdate", label: "Force update", type: "checkbox", default: false },
        ]}
        filters={[{ key: "platform", label: "Platform", options: PLATFORMS }]}
      />
    </>
  );
}
