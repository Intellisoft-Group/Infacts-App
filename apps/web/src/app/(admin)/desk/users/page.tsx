import { prisma } from "@/lib/prisma";
import { requirePage } from "@/lib/admin-guard";
import { Kpi, PageHeader, fmtNum } from "@/components/admin/ui";
import UsersTable from "@/components/admin/UsersTable";

export const metadata = { title: "App users" };
export const dynamic = "force-dynamic";

export default async function UsersPage() {
  const { canEdit } = await requirePage("users");
  const [installs, signed, guests] = await Promise.all([
    prisma.user.count({ where: { kind: "READER" } }),
    prisma.user.count({ where: { kind: "READER", guest: false } }),
    prisma.user.count({ where: { kind: "READER", guest: true } }),
  ]);
  return (
    <>
      <PageHeader title="App users" />
      <div className="grid-kpi">
        <Kpi compact label="Readers" value={fmtNum(installs)} />
        <Kpi compact label="Signed in" value={fmtNum(signed)} />
        <Kpi compact label="Guests" value={fmtNum(guests)} />
      </div>
      <UsersTable canEdit={canEdit} readersOnly />
    </>
  );
}
