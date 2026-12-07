import { prisma } from "@/lib/prisma";
import { requirePage } from "@/lib/admin-guard";
import { Kpi, PageHeader, fmtInr, fmtNum } from "@/components/admin/ui";
import ResourceManager from "@/components/admin/ResourceManager";

export const metadata = { title: "Advertisers & invoices" };
export const dynamic = "force-dynamic";

export default async function AdvertisersPage() {
  const { canEdit } = await requirePage("advertisers");
  const [advertisers, inv] = await Promise.all([prisma.advertiser.count(), prisma.invoice.groupBy({ by: ["status"], _sum: { amountInr: true }, _count: { _all: true } })]);
  const sum = (s: string) => inv.find((i) => i.status === s)?._sum.amountInr ?? 0;
  const cnt = (s: string) => inv.find((i) => i.status === s)?._count._all ?? 0;
  const billed = inv.filter((i) => i.status !== "void").reduce((n, i) => n + (i._sum.amountInr ?? 0), 0);
  return (
    <>
      <PageHeader title="Advertisers & invoices" />
      <div className="grid-kpi">
        <Kpi compact label="Advertisers" value={fmtNum(advertisers)} />
        <Kpi compact label="Billed" value={fmtInr(billed)} />
        <Kpi compact label="Paid" value={fmtInr(sum("paid"))} tone="up" hint={`${cnt("paid")} invoices`} />
        <Kpi compact label="Overdue" value={fmtInr(sum("overdue"))} alert={sum("overdue") > 0} hint={`${cnt("overdue")} invoices`} />
      </div>
      <ResourceManager
        resource="advertisers"
        title="Advertisers"
        canEdit={canEdit}
        createLabel="New advertiser"
        emptyText="No advertisers yet"
        columns={[
          { key: "name", label: "Advertiser", type: "strong" },
          { key: "email", label: "Email", type: "muted" },
          { key: "phone", label: "Phone", type: "muted" },
          { key: "_count.campaigns", label: "Campaigns", type: "num" },
          { key: "createdAt", label: "Added", type: "date" },
        ]}
        fields={[
          { key: "name", label: "Business name", required: true, full: true },
          { key: "email", label: "Email" },
          { key: "phone", label: "Phone" },
        ]}
      />
      <ResourceManager
        resource="invoices"
        title="Invoices"
        canEdit={canEdit}
        createLabel="Create invoice"
        searchable={false}
        emptyText="No invoices yet"
        columns={[
          { key: "advertiser.name", label: "Advertiser", type: "strong" },
          { key: "amountInr", label: "Amount", type: "inr" },
          { key: "dueAt", label: "Due", type: "date" },
          { key: "paidAt", label: "Paid", type: "date" },
          { key: "notes", label: "Notes", type: "clip" },
          { key: "status", label: "Status", type: "badge" },
        ]}
        fields={[
          { key: "advertiserId", label: "Advertiser", required: true, optionsFrom: { resource: "advertisers", labelKey: "name" } },
          { key: "amountInr", label: "Amount (₹)", type: "number", required: true },
          {
            key: "status",
            label: "Status",
            type: "select",
            default: "unpaid",
            options: ["unpaid", "paid", "overdue", "void"].map((v) => ({ value: v, label: v.charAt(0).toUpperCase() + v.slice(1) })),
          },
          { key: "dueAt", label: "Due", type: "datetime" },
          { key: "paidAt", label: "Paid on", type: "datetime" },
          { key: "notes", label: "Notes", type: "textarea" },
        ]}
        rowActions={[{ label: "Mark paid", tone: "success", body: { status: "paid" }, when: { key: "status", in: ["unpaid", "overdue"] } }]}
      />
    </>
  );
}
