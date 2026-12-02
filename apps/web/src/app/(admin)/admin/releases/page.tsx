import { requirePage } from "@/lib/admin-guard";
import { PageHeader } from "@/components/admin/ui";
import ResourceManager from "@/components/admin/ResourceManager";

export const metadata = { title: "App releases" };
export const dynamic = "force-dynamic";

const PLATFORMS = ["android", "ios", "web"].map((v) => ({ value: v, label: v }));

export default async function ReleasesPage() {
  const { canEdit } = await requirePage("settings");
  return (
    <>
      <PageHeader
        title="App releases"
        subtitle="Version notes and force-update flags the Reader/Reporter apps can check."
      />
      <ResourceManager
        resource="releases"
        canEdit={canEdit}
        createLabel="Add release"
        emptyText="No releases yet"
        emptyHint="Publish a version row when you ship a store build."
        columns={[
          { key: "platform", label: "Platform", type: "badge" },
          { key: "version", label: "Version", type: "strong" },
          { key: "buildNumber", label: "Build", type: "num" },
          { key: "forceUpdate", label: "Force update", type: "bool" },
          { key: "storeUrl", label: "Store URL", type: "link" },
          { key: "publishedAt", label: "Published", type: "date" },
        ]}
        fields={[
          { key: "platform", label: "Platform", type: "select", required: true, options: PLATFORMS, default: "android" },
          { key: "version", label: "Version", required: true, placeholder: "1.0.0" },
          { key: "buildNumber", label: "Build number", type: "number", required: true, default: 1 },
          { key: "forceUpdate", label: "Force update", type: "checkbox", default: false },
          { key: "notes", label: "Release notes", type: "textarea", full: true },
          { key: "storeUrl", label: "Store URL", type: "url", full: true },
        ]}
        filters={[{ key: "platform", label: "Platform", options: PLATFORMS }]}
      />
    </>
  );
}
