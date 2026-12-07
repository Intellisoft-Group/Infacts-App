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
        subtitle="Add separate Android and iOS rows. Readers compare build number on launch — Force update blocks the app; otherwise they can tap Later. Store URL opens Play or App Store for that platform."
      />
      <ResourceManager
        resource="releases"
        canEdit={canEdit}
        createLabel="Add release"
        emptyText="No releases yet"
        emptyHint="Create one row per platform with its store link (Play for Android, App Store for iOS)."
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
          {
            key: "storeUrl",
            label: "Store URL",
            placeholder: "https://play.google.com/store/apps/details?id=com.infacts.reader",
          },
        ]}
      />
    </>
  );
}
