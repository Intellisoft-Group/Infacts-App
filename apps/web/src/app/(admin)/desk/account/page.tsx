import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getStaffFromCookie } from "@/lib/admin-guard";
import { getAdminSessionId } from "@/lib/auth";
import { deviceLabel, MAX_ADMIN_SESSIONS } from "@/lib/admin-sessions";
import { staffLoginHref } from "@/lib/staff-paths";
import { PageHeader } from "@/components/admin/ui";
import { AccountAccessCard, AccountProfileCard, AccountSecurityCard } from "@/components/admin/AccountForm";
import SessionsCard from "@/components/admin/SessionsCard";
import { SignOut } from "@/components/admin/Sidebar";

export const metadata = { title: "My account" };
export const dynamic = "force-dynamic";

const tz = "Asia/Kolkata";
const hhmm = (d: Date) => d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: tz });
const dayLabel = (d: Date, i: number) => (i === 0 ? "Today" : d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: tz }));
const short = (d: Date) => d.toLocaleDateString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: tz });

export default async function AccountPage() {
  const ctx = await getStaffFromCookie();
  if (!ctx) redirect(staffLoginHref());
  const now = new Date();
  const [staff, adminSessions, currentSessionId] = await Promise.all([
    prisma.staff.findUnique({ where: { id: ctx.staffId }, include: { user: true } }),
    prisma.adminSession.findMany({
      where: { userId: ctx.userId, expiresAt: { gt: now } },
      orderBy: { createdAt: "desc" },
      take: MAX_ADMIN_SESSIONS,
    }),
    getAdminSessionId(),
  ]);
  const visible = ctx.permissions
    .filter((p) => p.level !== "NONE")
    .slice()
    .sort((a, b) => {
      const rank = { FULL: 0, EDIT: 1, VIEW: 2 } as Record<string, number>;
      const d = (rank[a.level] ?? 9) - (rank[b.level] ?? 9);
      return d !== 0 ? d : a.area.localeCompare(b.area);
    });
  const displayName = ctx.name ?? "Staff member";
  const initials = displayName
    .split(/[\s@.]+/)
    .filter(Boolean)
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  const contact = ctx.email ?? staff?.user.phone ?? "—";
  const avatarUrl = staff?.user.avatarUrl ?? null;
  const start = staff?.shiftStart ?? null;
  const end = staff?.shiftEnd ?? null;
  const hasShift = !!(start && end);
  const nowHM = hhmm(now);
  const onDuty = hasShift && nowHM >= hhmm(start!) && nowHM <= hhmm(end!);
  const days = Array.from({ length: 4 }, (_, i) => new Date(now.getTime() + i * 86_400_000));

  return (
    <>
      <PageHeader title="My account">
        <SignOut className="btn" />
      </PageHeader>

      <div className="acct-grid">
        <AccountProfileCard
          name={displayName}
          initials={initials}
          avatarUrl={avatarUrl}
          subtitle={contact}
          rows={[
            { label: "Role", value: ctx.roleName },
            { label: "Scope", value: ctx.districtScope ?? "All locations" },
            { label: "Areas you can open", value: `${visible.length}` },
            {
              label: "Member since",
              value: staff ? staff.createdAt.toLocaleDateString("en-IN", { month: "short", year: "numeric", timeZone: tz }) : "—",
            },
          ]}
        />

        <AccountSecurityCard totpEnabled={!!staff?.totpEnabled} />

        <SessionsCard
          maxSessions={MAX_ADMIN_SESSIONS}
          sessions={adminSessions.map((s) => ({
            id: s.id,
            label: deviceLabel(s.userAgent),
            started: short(s.createdAt),
            expires: s.expiresAt.toLocaleDateString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: tz }),
            current: s.id === currentSessionId,
          }))}
        />

        <section className="card acct-card">
          <div className="acct-card-head">
            <h2>My shifts</h2>
            {hasShift && <span className={`badge ${onDuty ? "success" : ""}`}>{onDuty ? "On duty now" : "Off duty now"}</span>}
          </div>
          <span className="acct-hint">Duty access works only in these hours.</span>
          {hasShift ? (
            days.map((d, i) => (
              <div className="acct-row" key={i}>
                <span>{dayLabel(d, i)}</span>
                <b>
                  {hhmm(start!)} – {hhmm(end!)}
                </b>
              </div>
            ))
          ) : (
            <div className="acct-row">
              <span>No shift window set</span>
              <b>Any time</b>
            </div>
          )}
        </section>

        <AccountAccessCard permissions={visible} />
      </div>
    </>
  );
}
