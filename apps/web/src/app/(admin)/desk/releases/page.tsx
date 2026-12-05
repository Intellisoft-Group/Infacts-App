import { requirePage } from "@/lib/admin-guard";
import { PageHeader } from "@/components/admin/ui";
import ResourceManager from "@/components/admin/ResourceManager";

export const metadata = { title: "App releases" };

export default async function ReleasesPage() {
  const { canEdit } = await requirePage("settings");
  return (
    <>
      <PageHeader
        title="App releases"
        subtitle="Version and force-update notes the apps check on launch."
      />
      <ResourceManager
        resource="releases"
        canEdit={canEdit}
        createLabel="Add release"
        emptyText="No releases yet"
        emptyHint="Publish Android, iOS or web version notes here."
        limit={100}
        columns={[
          { key: "platform", label: "Platform", type: "chip" },
          { key: "version", label: "Version", type: "strong" },
          { key: "buildNumber", label: "Build", type: "num" },
          { key: "forceUpdate", label: "Force update", type: "bool" },
          { key: "publishedAt", label: "Published", type: "date" },
          { key: "storeUrl", label: "Store URL", type: "link" },
        ]}
        fields={[
          {
            key: "platform",
            label: "Platform",
            type: "select",
            required: true,
            options: [
              { value: "android", label: "Android" },
              { value: "ios", label: "iOS" },
              { value: "web", label: "Web" },
            ],
          },
          { key: "version", label: "Version", required: true, placeholder: "1.2.0" },
          { key: "buildNumber", label: "Build number", type: "number", required: true },
          { key: "forceUpdate", label: "Force update", type: "checkbox", default: false },
          { key: "notes", label: "Release notes", type: "textarea" },
          { key: "storeUrl", label: "Store URL", placeholder: "https://…" },
        ]}
      />
    </>
  );
}
