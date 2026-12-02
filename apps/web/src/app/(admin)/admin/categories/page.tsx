import { requirePage } from "@/lib/admin-guard";
import { PageHeader } from "@/components/admin/ui";
import ResourceManager from "@/components/admin/ResourceManager";

export const metadata = { title: "Categories" };

export default async function CategoriesPage() {
  const { canEdit } = await requirePage("settings");
  return (
    <>
      <PageHeader
        title="Categories"
        subtitle="Topic channels the apps use to organise news — for example Politics, Sports or Local."
      />
      <ResourceManager
        resource="categories"
        canEdit={canEdit}
        createLabel="Add category"
        emptyText="No categories yet"
        emptyHint="Add topic channels the apps use to organise news — for example Politics, Sports or Local."
        limit={100}
        columns={[
          { key: "sortOrder", label: "#", type: "num" },
          { key: "nameEn", label: "Category", type: "strong" },
          { key: "slug", label: "Slug", type: "muted" },
          { key: "nameTe", label: "తెలుగు" },
          { key: "nameHi", label: "हिन्दी" },
          { key: "nameTa", label: "தமிழ்" },
          { key: "active", label: "Shown in app", type: "bool" },
        ]}
        fields={[
          { key: "slug", label: "Slug", required: true, placeholder: "politics" },
          { key: "nameEn", label: "English name", required: true },
          { key: "nameTe", label: "Telugu name" },
          { key: "nameHi", label: "Hindi name" },
          { key: "nameTa", label: "Tamil name" },
          { key: "icon", label: "Icon key" },
          { key: "sortOrder", label: "Sort order", type: "number", default: 0 },
          { key: "active", label: "Active", type: "checkbox", default: true },
        ]}
      />
    </>
  );
}
