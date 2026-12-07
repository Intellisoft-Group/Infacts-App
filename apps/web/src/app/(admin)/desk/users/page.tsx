import { prisma } from "@/lib/prisma";
import { requirePage } from "@/lib/admin-guard";
import { activeCutoff, onlineCutoff } from "@/lib/reader-activity";
import { Kpi, PageHeader, fmtNum } from "@/components/admin/ui";
import UsersTable from "@/components/admin/UsersTable";

export const metadata = { title: "App users" };
export const dynamic = "force-dynamic";

export default async function UsersPage() {
  const { canEdit } = await requirePage("users");
  const now = new Date();
  const onlineSince = onlineCutoff(now);
  const activeSince = activeCutoff(now);
  const reader = { kind: "READER" as const };

  const [installs, signed, guests, withApp, online, active7d] = await Promise.all([
    prisma.user.count({ where: reader }),
    prisma.user.count({ where: { ...reader, guest: false } }),
    prisma.user.count({ where: { ...reader, guest: true } }),
    prisma.user.count({ where: { ...reader, fcmTokens: { some: {} } } }),
    prisma.user.count({
      where: { ...reader, fcmTokens: { some: { activeOnFeedAt: { gte: onlineSince } } } },
    }),
    prisma.user.count({
      where: {
        ...reader,
        fcmTokens: { some: {} },
        lastSeenAt: { gte: activeSince },
      },
    }),
  ]);
  const notInstalled = Math.max(0, installs - withApp);

  return (
    <>
      <PageHeader title="App users" />
      <div className="grid-kpi">
        <Kpi compact label="Readers" value={fmtNum(installs)} />
        <Kpi compact label="Signed in" value={fmtNum(signed)} />
        <Kpi compact label="Guests" value={fmtNum(guests)} />
        <Kpi compact label="Installed" value={fmtNum(withApp)} />
        <Kpi compact label="Online now" value={fmtNum(online)} />
        <Kpi compact label="Active (7d)" value={fmtNum(active7d)} />
        <Kpi compact label="Not installed" value={fmtNum(notInstalled)} />
      </div>
      <UsersTable canEdit={canEdit} readersOnly />
    </>
  );
}
