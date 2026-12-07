import Link from "next/link";
import { redirect } from "next/navigation";
import { areaLabel } from "@/lib/admin-areas";
import { getStaffFromCookie } from "@/lib/admin-guard";
import { staffLoginHref } from "@/lib/staff-paths";
import { ADMIN_AREAS } from "@/lib/tokens";
import { Icon, PageHeader } from "@/components/admin/ui";
import AccessRequestForm from "@/components/admin/AccessRequestForm";

export const metadata = { title: "Access states" };
export const dynamic = "force-dynamic";

const APPROVER: Record<string, { approver: string; reason: string }> = {
  dashboard: { approver: "Platform admin", reason: "See today’s newsroom numbers" },
  posts: { approver: "Managing Editor", reason: "Find a story I worked on" },
  editor: { approver: "Managing Editor", reason: "Write a story for my desk" },
  review: { approver: "Desk Editor", reason: "Approve a contributor story" },
  breaking: { approver: "Editor-in-Chief", reason: "Pin a developing story" },
  push: { approver: "Editor-in-Chief", reason: "Send a push for a live story" },
  curation: { approver: "Managing Editor", reason: "Reorder cards in my edition" },
  audio: { approver: "Managing Editor", reason: "Publish today’s audio brief" },
  local: { approver: "Managing Editor", reason: "Update a local data feed" },
  media: { approver: "Photo Editor", reason: "Check image rights" },
  factcheck: { approver: "Standards & Ethics Editor", reason: "Publish a correction" },
  forwards: { approver: "Standards & Ethics Editor", reason: "Check a viral forward" },
  reports: { approver: "Trust & Safety Lead", reason: "Review a reported story" },
  grievance: { approver: "Grievance Officer", reason: "Look up a reader complaint" },
  legal: { approver: "Legal Counsel", reason: "Check a hold on a story" },
  reporters: { approver: "Contributor Network Manager", reason: "Check a contributor’s status" },
  tasks: { approver: "Contributor Network Manager", reason: "Post a paid task" },
  payouts: { approver: "Finance Controller", reason: "Check a contributor’s pending payment" },
  ads: { approver: "Ad Operations", reason: "Check campaign delivery" },
  advertisers: { approver: "Finance Controller", reason: "Look up an invoice" },
  analytics: { approver: "Platform admin", reason: "Pull a performance report" },
  users: { approver: "Support Lead", reason: "Answer a reader ticket" },
  exports: { approver: "Platform admin", reason: "Export a weekly report" },
  staff: { approver: "a super admin", reason: "Add a new colleague" },
  roles: { approver: "a super admin", reason: "Check what a role can open" },
  settings: { approver: "CTO / Head of Engineering", reason: "Change platform settings" },
  automation: { approver: "Managing Editor / Desk lead", reason: "Run ingest or change a feed" },
};

const AREAS: Record<string, { label: string; approver: string; reason: string }> = Object.fromEntries(
  ADMIN_AREAS.map((a) => {
    const meta = APPROVER[a] ?? { approver: "a super admin", reason: "Open this area" };
    return [a, { label: areaLabel(a), ...meta }];
  }),
);

const card: React.CSSProperties = {
  background: "#fff",
  borderRadius: 16,
  boxShadow: "0 8px 24px rgba(20,22,28,0.08)",
  boxSizing: "border-box",
};
const cap = (c: string): React.CSSProperties => ({ fontSize: 13, fontWeight: 800, letterSpacing: "0.04em", color: c });
const note: React.CSSProperties = { fontSize: 12.5, lineHeight: 1.45, color: "#3B3F4A" };
const lockedVal: React.CSSProperties = {
  height: 32,
  padding: "0 12px",
  borderRadius: 8,
  background: "#F6F7F9",
  color: "#8A8F9C",
  display: "flex",
  alignItems: "center",
  fontSize: 13.5,
  fontWeight: 600,
  gap: 6,
};

export default async function AccessStatesPage({ searchParams }: { searchParams: Promise<{ area?: string }> }) {
  const ctx = await getStaffFromCookie();
  if (!ctx) redirect(staffLoginHref());
  const sp = await searchParams;
  const area = sp.area && AREAS[sp.area] ? sp.area : "payouts";
  const a = AREAS[area];
  const denied = !!(sp.area && AREAS[sp.area]);

  return (
    <>
      <PageHeader title="Access states">
        <Link href="/desk/access-views" className="btn">
          Role menu preview
        </Link>
      </PageHeader>
      {denied && <div className="alert warn">Your role can’t open “{a.label}”. You can ask for access below.</div>}

      <div className="soft-grid">
        {/* 1 · NO ACCESS */}
        <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <span style={cap("#A62916")}>1 · NO ACCESS</span>
          <div style={{ ...card, padding: 24, display: "flex", flexDirection: "column", gap: 12, minHeight: 380 }}>
            <span style={{ width: 48, height: 48, borderRadius: 24, background: "#F0F1F4", display: "flex", alignItems: "center", justifyContent: "center", color: "#14161C" }}>
              <Icon name="lock" size={22} />
            </span>
            <span style={{ fontFamily: "var(--font-space), sans-serif", fontSize: 20, fontWeight: 700 }}>You don’t have access to {a.label}</span>
            <span style={{ fontSize: 13.5, lineHeight: 1.5, color: "#3B3F4A" }}>
              Your role, <b>{ctx.roleName}{ctx.districtScope ? ` · ${ctx.districtScope}` : ""}</b>, can’t open this area.
            </span>
            <AccessRequestForm key={area} area={area} approver={a.approver} defaultReason={a.reason} />
          </div>
          <span style={note}>Hidden from the menu. Direct links land here.</span>
        </section>

        {/* 2 · VIEW ONLY */}
        <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <span style={cap("#1E4E8C")}>2 · VIEW ONLY</span>
          <div style={{ ...card, overflow: "hidden", minHeight: 380, display: "flex", flexDirection: "column" }}>
            <div style={{ background: "#E5EEFB", color: "#1E4E8C", padding: "10px 16px", fontSize: 13, fontWeight: 600, display: "flex", gap: 8, alignItems: "center" }}>
              <Icon name="eye" size={16} />
              View only for your role
            </div>
            <div style={{ padding: 18, display: "flex", flexDirection: "column" }}>
              <span style={{ fontSize: 16, fontWeight: 700, marginBottom: 8 }}>Notifications</span>
              {[
                ["Daily cap per reader", "8"],
                ["Quiet hours", "10 pm – 7 am"],
                ["Breaking needs", "Editor approval"],
              ].map(([k, v]) => (
                <div key={k} style={{ minHeight: 50, display: "flex", alignItems: "center", justifyContent: "space-between", borderTop: "1px solid #F0F1F4" }}>
                  <span style={{ fontSize: 14 }}>{k}</span>
                  <span style={lockedVal}>
                    {v} <Icon name="lock" size={12} />
                  </span>
                </div>
              ))}
              <button disabled className="btn" style={{ marginTop: 14, height: 42, border: 0, background: "#ECEDF1", color: "#8A8F9C", fontWeight: 700 }}>
                Save changes
              </button>
            </div>
          </div>
          <span style={note}>Same page, fields locked, save off.</span>
        </section>

        {/* 3 · ACTION ABOVE YOUR ROLE */}
        <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <span style={cap("#7A5300")}>3 · ACTION ABOVE YOUR ROLE</span>
          <div style={{ ...card, padding: 20, display: "flex", flexDirection: "column", gap: 12, minHeight: 380 }}>
            <span style={{ fontSize: 12, color: "#5B6070" }}>All posts / Edit</span>
            <span style={{ fontSize: 17, fontWeight: 700, lineHeight: 1.35 }}>Road widening work starts near the bus depot</span>
            <div style={{ height: 92, borderRadius: 10, background: "#F6F7F9", padding: "10px 12px", fontSize: 13, lineHeight: 1.5, color: "#3B3F4A" }}>
              Work to widen the main road near the city bus depot began this morning. One lane is closed and traffic is being diverted…
            </div>
            <div style={{ position: "relative", display: "flex", gap: 10, marginTop: 52 }}>
              <div style={{ position: "absolute", left: 0, bottom: 52, background: "#14161C", color: "#fff", fontSize: 12.5, lineHeight: 1.4, padding: "8px 10px", borderRadius: 8, width: 230 }}>
                Publishing needs a Desk Editor. Send it for review.
              </div>
              <button disabled aria-describedby="pubtip" className="btn ghost-locked" style={{ flex: 1, height: 44, fontWeight: 700 }}>
                Publish now
              </button>
              <button className="btn primary" style={{ flex: 1, height: 44 }}>
                Send for review
              </button>
            </div>
          </div>
          <span style={note}>Copy Editor’s view. Locked buttons say who can act.</span>
        </section>

        {/* 4 · SECOND APPROVER */}
        <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <span style={cap("#1F6B3D")}>4 · NEEDS A SECOND APPROVER</span>
          <div style={{ ...card, padding: 20, display: "flex", flexDirection: "column", gap: 12, minHeight: 300 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <span style={{ fontSize: 16, fontWeight: 700 }}>Contributor payout · week 48</span>
              <span className="badge warning">1 of 2 approvals</span>
            </div>
            <span style={{ fontFamily: "var(--font-space), sans-serif", fontSize: 30, fontWeight: 700 }}>
              ₹2,48,500 <span style={{ fontSize: 14, fontWeight: 500, color: "#5B6070" }}>· 312 contributors</span>
            </span>
            <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
              <span>✓ Prepared by Ravi T. (Accounts Executive) · 10:12</span>
              <span>✓ Approved by Imtiaz S. (Finance Controller) · 10:42</span>
              <span style={{ color: "#7A5300" }}>● Waiting for one more Finance Controller or super admin</span>
            </div>
            <div style={{ display: "flex", gap: 10 }}>
              <button className="btn success" style={{ flex: 1, height: 44 }}>
                Approve &amp; release
              </button>
              <button className="btn" style={{ flex: 1, height: 44, border: "1.5px solid #DADCE3" }}>
                Send back
              </button>
            </div>
          </div>
          <span style={note}>Money, roles, deletions and releases need two people.</span>
        </section>

        {/* 5 · TEMPORARY / EMERGENCY */}
        <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <span style={cap("#A62916")}>5 · TEMPORARY / EMERGENCY ACCESS</span>
          <div style={{ ...card, overflow: "hidden", minHeight: 300, display: "flex", flexDirection: "column" }}>
            <div style={{ background: "#A62916", color: "#fff", padding: "10px 16px", fontSize: 13, fontWeight: 700, display: "flex", justifyContent: "space-between" }}>
              <span>Break-glass admin active</span>
              <span>ends in 42:10</span>
            </div>
            <div style={{ padding: 18, display: "flex", flexDirection: "column", gap: 10, fontSize: 13, lineHeight: 1.5, color: "#3B3F4A" }}>
              <span>
                <b style={{ color: "#14161C" }}>Reason:</b> Push service down during a breaking story.
              </span>
              <span>
                <b style={{ color: "#14161C" }}>Approved by:</b> Rahul V. and Sneha A. at 14:02
              </span>
              <span>
                <b style={{ color: "#14161C" }}>Recorded:</b> every action is logged and reviewed.
              </span>
              <button className="btn" style={{ marginTop: 6, border: "1.5px solid #A62916", color: "#A62916", fontWeight: 700 }}>
                End emergency access now
              </button>
            </div>
          </div>
          <span style={note}>Temporary roles expire on their own. Break-glass lasts 60 min.</span>
        </section>

        {/* 6 · SCOPE LIMITS */}
        <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <span style={cap("#3B3F4A")}>6 · SCOPE LIMITS</span>
          <div style={{ ...card, padding: 20, display: "flex", flexDirection: "column", gap: 10, minHeight: 300 }}>
            <span style={{ fontSize: 16, fontWeight: 700 }}>Review queue</span>
            <span style={{ fontSize: 12.5, fontWeight: 600, background: "#E5EEFB", color: "#1E4E8C", borderRadius: 8, padding: "6px 10px", alignSelf: "flex-start" }}>
              Showing your scope: {ctx.districtScope ? ctx.districtScope : "All assigned districts"}
            </span>
            <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13.5 }}>
              <span style={{ borderTop: "1px solid #F0F1F4", paddingTop: 8, color: "#3B3F4A" }}>
                Queues and lists only include stories in your assigned editions and districts.
              </span>
              <span style={{ borderTop: "1px solid #F0F1F4", paddingTop: 8, color: "#8A8F9C" }}>
                Content outside your scope stays hidden from this view.
              </span>
            </div>
          </div>
          <span style={note}>Lists and exports show only your editions and districts.</span>
        </section>
      </div>
    </>
  );
}
