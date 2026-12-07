import { prisma } from "@/lib/prisma";
import { requirePage } from "@/lib/admin-guard";
import { Kpi, PageHeader, fmtNum } from "@/components/admin/ui";
import ResourceManager from "@/components/admin/ResourceManager";

export const metadata = { title: "Local essentials" };
export const dynamic = "force-dynamic";

const KINDS = ["power", "water", "weather", "mandi_tomato", "mandi_onion", "fuel_petrol", "fuel_diesel", "gold", "traffic", "other"];
const kindLabel = (k: string) => k.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

export default async function LocalPage() {
  const { canEdit } = await requirePage("local");
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const dayAgo = new Date(Date.now() - 86_400_000);
  const [places, today, kinds, stale] = await Promise.all([
    prisma.localEssential.groupBy({ by: ["locationId"] }),
    prisma.localEssential.count({ where: { updatedAt: { gte: start } } }),
    prisma.localEssential.groupBy({ by: ["kind"] }),
    prisma.localEssential.count({ where: { updatedAt: { lt: dayAgo } } }),
  ]);
  return (
    <>
      <PageHeader title="Local essentials" />
      <div className="grid-kpi">
        <Kpi compact label="Places covered" value={fmtNum(places.length)} />
        <Kpi compact label="Updated today" value={fmtNum(today)} />
        <Kpi compact label="Kinds tracked" value={kinds.length} />
        <Kpi compact label="Older than a day" value={fmtNum(stale)} alert={stale > 0} />
      </div>
      <ResourceManager
        resource="local"
        title="Data feeds"
        canEdit={canEdit}
        createLabel="Add essential"
        emptyText="No local essentials yet"
        columns={[
          { key: "title", label: "Feed", type: "strong" },
          { key: "kind", label: "Kind", type: "chip" },
          { key: "location.name", label: "Coverage" },
          { key: "value", label: "Value", type: "strong" },
          { key: "unit", label: "Unit", type: "muted" },
          { key: "updatedAt", label: "Updated", type: "date" },
          { key: "updatedAt", label: "Status", type: "fresh" },
        ]}
        fields={[
          { key: "locationId", label: "Location", required: true, optionsFrom: { resource: "locations", labelKey: "name" } },
          { key: "kind", label: "Kind", type: "select", required: true, options: KINDS.map((k) => ({ value: k, label: kindLabel(k) })) },
          { key: "title", label: "Title", required: true },
          { key: "value", label: "Value", required: true },
          { key: "unit", label: "Unit", placeholder: "₹/kg, °C…" },
        ]}
        filters={[{ key: "kind", label: "Kind", options: KINDS.map((k) => ({ value: k, label: kindLabel(k) })) }]}
      />
    </>
  );
}