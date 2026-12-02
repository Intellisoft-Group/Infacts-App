import { requirePage } from "@/lib/admin-guard";
import { NEWS_PLACE_HIERARCHY } from "@/lib/location-labels";
import { PageHeader } from "@/components/admin/ui";
import LocationsTree from "@/components/admin/LocationsTree";

export const metadata = { title: "Locations" };

export default async function LocationsPage() {
  const { canEdit } = await requirePage("settings");
  return (
    <>
      <PageHeader
        title="Locations"
        subtitle={`${NEWS_PLACE_HIERARCHY}. Story languages (English / Telugu / Hindi / Tamil) are edited on each post — not here.`}
      />
      <LocationsTree canEdit={canEdit} />
    </>
  );
}
