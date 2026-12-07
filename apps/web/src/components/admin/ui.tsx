import Link from "next/link";

export function PageHeader({
  title,
  subtitle,
  crumb,
  children,
}: {
  title: string;
  subtitle?: React.ReactNode;
  /** breadcrumb, e.g. [{label:"News articles",href:"/desk/posts"},{label:"New article"}] */
  crumb?: { label: string; href?: string }[];
  children?: React.ReactNode;
}) {
  return (
    <div className="page-head">
      <div>
        {crumb && (
          <span className="crumb">
            {crumb.map((c, i) => (
              <span key={c.label}>
                {i > 0 && " / "}
                {c.href ? <Link href={c.href}>{c.label}</Link> : c.label}
              </span>
            ))}
          </span>
        )}
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {children && <div className="actions">{children}</div>}
    </div>
  );
}

export function Kpi({
  label,
  value,
  hint,
  tone,
  alert,
  href,
  compact,
}: {
  label: string;
  value: React.ReactNode;
  hint?: string;
  /** colour of the note line: up = green, warn = deep red */
  tone?: "up" | "warn";
  alert?: boolean;
  href?: string;
  compact?: boolean;
}) {
  const body = (
    <div className={`card kpi${alert ? " kpi-alert" : ""}${compact ? " compact" : ""}`}>
      <span className="k-label">{label}</span>
      <span className="k-value">{value}</span>
      {hint && <span className={`k-hint${tone ? " " + tone : ""}`}>{hint}</span>}
    </div>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

/** Foundations status pills: In review amber · Published green · Scheduled blue · Rejected red */
const TONES: Record<string, string> = {
  PUBLISHED: "success",
  LIVE: "success",
  PAID: "success",
  APPROVED: "success",
  ACTIVE: "success",
  TRUE: "success",
  RESOLVED: "success",
  SENT: "success",
  ACTIONED: "success",
  VERIFIED: "success",
  IN_REVIEW: "warning",
  UNDER_REVIEW: "warning",
  CHECKING: "warning",
  PENDING: "warning",
  OPEN: "warning",
  UNPAID: "warning",
  NEEDS_APPROVAL: "warning",
  SCHEDULED: "info",
  PROCESSING: "info",
  CLAIMED: "info",
  REVIEWING: "info",
  IN_PROGRESS: "info",
  REJECTED: "error",
  FALSE: "error",
  FAILED: "error",
  OVERDUE: "error",
  MISLEADING: "error",
  BREAKING: "solid-red",
  PAUSED: "",
  DRAFT: "",
  ARCHIVED: "",
  ENDED: "",
  EXPIRED: "",
};

export function Badge({ children, tone }: { children: React.ReactNode; tone?: string }) {
  const key = String(children);
  const t = tone ?? TONES[key.toUpperCase().replace(/ /g, "_")] ?? "";
  const label = key.replace(/_/g, " ");
  const pretty = /^[A-Z_ ]+$/.test(key) && t !== "solid-red" ? label.charAt(0) + label.slice(1).toLowerCase() : label;
  return <span className={`badge ${t}`}>{pretty}</span>;
}

export function fmtDate(d?: Date | string | null, withTime = true) {
  if (!d) return "—";
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return "—";
  return dt.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
    timeZone: "Asia/Kolkata",
  });
}

export const fmtNum = (n: number | null | undefined) => (n ?? 0).toLocaleString("en-IN");
export const fmtInr = (n: number | null | undefined) =>
  "₹" + (n ?? 0).toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
export const fmtCompact = (n: number) =>
  n >= 10_000_000 ? `${(n / 10_000_000).toFixed(1)}Cr` : n >= 100_000 ? `${(n / 100_000).toFixed(1)}L` : n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, "")}K` : String(n);

const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** AdminDashboard bar chart — peach bars, today in brand red, 200px plot. */
export function BarChart({ data, height = 160 }: { data: { label: string; value: number }[]; height?: number }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div role="img" aria-label="Bar chart of daily values for the last days">
      <div className="bars">
        {data.map((d, i) => (
          <div className="bar-col" key={d.label} title={`${d.label}: ${d.value}`}>
            <span className="bar-val">{d.value ? fmtCompact(d.value) : ""}</span>
            <span className={`bar${i === data.length - 1 ? " today" : ""}`} style={{ height: Math.max(2, Math.round((d.value / max) * height)) }} />
          </div>
        ))}
      </div>
      <div className="bar-labels">
        {data.map((d) => (
          <span key={d.label}>{/^\d{4}-\d{2}-\d{2}$/.test(d.label) ? DOW[new Date(d.label + "T00:00:00Z").getUTCDay()] : d.label}</span>
        ))}
      </div>
    </div>
  );
}

export function HBars({ rows }: { rows: { label: string; value: number; hint?: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length) return <div className="empty">No data yet</div>;
  return (
    <div>
      {rows.map((r) => (
        <div className="hbar" key={r.label}>
          <div style={{ width: 130 }} className="clip small">
            {r.label}
          </div>
          <div className="track">
            <div className="fill" style={{ width: `${(r.value / max) * 100}%` }} />
          </div>
          <div className="small strong" style={{ width: 70, textAlign: "right" }}>
            {fmtNum(r.value)}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Link-based page tabs with count chips (8-05 Posts: All 7 · Review queue 2 …). */
export function TabsNav({ tabs }: { tabs: { label: string; href: string; count?: number; active: boolean }[] }) {
  return (
    <nav className="tabs" aria-label="Filter">
      {tabs.map((t) => (
        <Link key={t.label} href={t.href} className={`tab${t.active ? " active" : ""}`}>
          {t.label}
          {t.count !== undefined && <span className="n">{t.count}</span>}
        </Link>
      ))}
    </nav>
  );
}

export function EmptyState({ title, hint, children }: { title: string; hint?: string; children?: React.ReactNode }) {
  return (
    <div className="empty">
      <div className="e-title">{title}</div>
      {hint && <div>{hint}</div>}
      {children && <div style={{ marginTop: 12 }}>{children}</div>}
    </div>
  );
}

export type IconName =
  | "search"
  | "lock"
  | "eye"
  | "eyeOff"
  | "users"
  | "external"
  | "heart"
  | "like"
  | "dislike"
  | "bookmark"
  | "share"
  | "more"
  | "check"
  | "home"
  | "chart"
  | "pen"
  | "list"
  | "inbox"
  | "bolt"
  | "bell"
  | "calendar"
  | "play"
  | "layers"
  | "headphones"
  | "pin"
  | "image"
  | "shield"
  | "forward"
  | "flag"
  | "message"
  | "scale"
  | "badge"
  | "mic"
  | "key"
  | "checklist"
  | "wallet"
  | "megaphone"
  | "spark"
  | "building"
  | "download"
  | "map"
  | "tag"
  | "settings"
  | "rocket"
  | "plug"
  | "scroll";

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };
  switch (name) {
    case "search":
      return (
        <svg {...common} strokeWidth={1.7}>
          <circle cx="11" cy="11" r="6.2" />
          <path d="M20 20l-3.8-3.8" />
        </svg>
      );
    case "lock":
      return (
        <svg {...common} strokeWidth={2}>
          <rect x="5" y="11" width="14" height="9" rx="2" />
          <path d="M8 11V8a4 4 0 0 1 8 0v3" />
        </svg>
      );
    case "eye":
      return (
        <svg {...common} strokeWidth={2}>
          <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
          <circle cx="12" cy="12" r="3" />
        </svg>
      );
    case "eyeOff":
      return (
        <svg {...common} strokeWidth={2}>
          <path d="M3 3l18 18" />
          <path d="M10.6 10.6a2 2 0 0 0 2.8 2.8" />
          <path d="M9.9 5.1A10.4 10.4 0 0 1 12 5c6.5 0 10 7 10 7a17.6 17.6 0 0 1-4.2 4.8" />
          <path d="M6.1 6.1A17.3 17.3 0 0 0 2 12s3.5 7 10 7a9.8 9.8 0 0 0 4.3-1" />
        </svg>
      );
    case "users":
      return (
        <svg {...common} strokeWidth={2}>
          <circle cx="9" cy="8" r="3.5" />
          <path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5M16 4.5a3.5 3.5 0 0 1 0 7M18.5 14.8c1.7.8 2.7 2.6 3 5.2" />
        </svg>
      );
    case "external":
      return (
        <svg {...common} strokeWidth={2}>
          <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
        </svg>
      );
    case "heart":
      return (
        <svg {...common}>
          <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />
        </svg>
      );
    case "like":
      /* Material outlined thumb_up */
      return (
        <svg {...common} strokeWidth={1.7}>
          <path d="M7 22V11H3.8a1.8 1.8 0 0 0-1.8 1.9l1.1 7.2A2 2 0 0 0 5.1 22H7z" />
          <path d="M7 11l3.2-6.4A2.2 2.2 0 0 1 12.2 3.5H12.6a1.6 1.6 0 0 1 1.5 2.1L13.2 11H20a2 2 0 0 1 2 2.3l-1.2 7A2 2 0 0 1 18.8 22H7" />
        </svg>
      );
    case "dislike":
      /* Material outlined thumb_down */
      return (
        <svg {...common} strokeWidth={1.7}>
          <path d="M17 2v11h3.2a1.8 1.8 0 0 0 1.8-1.9l-1.1-7.2A2 2 0 0 0 18.9 2H17z" />
          <path d="M17 13l-3.2 6.4a2.2 2.2 0 0 1-2 1.1H11.4a1.6 1.6 0 0 1-1.5-2.1L10.8 13H4a2 2 0 0 1-2-2.3l1.2-7A2 2 0 0 1 5.2 2H17" />
        </svg>
      );
    case "bookmark":
      /* Material outlined bookmark */
      return (
        <svg {...common} strokeWidth={1.7}>
          <path d="M6.5 4.5h11A1.5 1.5 0 0 1 19 6v14.2l-7-3.4-7 3.4V6A1.5 1.5 0 0 1 6.5 4.5z" />
        </svg>
      );
    case "share":
      /* Material outlined share (Android) */
      return (
        <svg {...common} strokeWidth={1.7}>
          <circle cx="18" cy="5" r="2.4" />
          <circle cx="6" cy="12" r="2.4" />
          <circle cx="18" cy="19" r="2.4" />
          <path d="M8.2 10.8l7.6-4.4M8.2 13.2l7.6 4.4" />
        </svg>
      );
    case "more":
      /* Material more_vert */
      return (
        <svg {...common} fill="currentColor" stroke="none">
          <circle cx="12" cy="5" r="1.65" />
          <circle cx="12" cy="12" r="1.65" />
          <circle cx="12" cy="19" r="1.65" />
        </svg>
      );
    case "check":
      return (
        <svg {...common} strokeWidth={2.4}>
          <path d="M5 12.5l4.5 4.5L19 7.5" />
        </svg>
      );
    case "home":
      return (
        <svg {...common}>
          <path d="M4 10.5L12 4l8 6.5V20a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1v-9.5z" />
        </svg>
      );
    case "chart":
      return (
        <svg {...common}>
          <path d="M4 19h16M7 16V10M12 16V7M17 16v-4" />
        </svg>
      );
    case "pen":
      return (
        <svg {...common}>
          <path d="M4 20l4.5-1.2L19 8.3a2 2 0 0 0 0-2.8L18.5 5a2 2 0 0 0-2.8 0L5.2 15.5 4 20z" />
          <path d="M14.5 6.5l3 3" />
        </svg>
      );
    case "list":
      return (
        <svg {...common}>
          <path d="M9 7h11M9 12h11M9 17h11M5 7h.01M5 12h.01M5 17h.01" />
        </svg>
      );
    case "inbox":
      return (
        <svg {...common}>
          <path d="M4 13l2.5-7.5A2 2 0 0 1 8.4 4h7.2a2 2 0 0 1 1.9 1.5L20 13v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-5z" />
          <path d="M4 13h4.5l1.5 2h4l1.5-2H20" />
        </svg>
      );
    case "bolt":
      return (
        <svg {...common}>
          <path d="M13 3L5 14h6l-1 7 9-12h-6l0-6z" />
        </svg>
      );
    case "bell":
      /* Material outlined notifications */
      return (
        <svg {...common} strokeWidth={1.7}>
          <path d="M6.2 9.2a5.8 5.8 0 0 1 11.6 0c0 3.4.9 4.8 1.7 5.8H4.5c.8-1 1.7-2.4 1.7-5.8z" />
          <path d="M10 18.5a2 2 0 0 0 4 0" />
        </svg>
      );
    case "calendar":
      /* Material outlined calendar_today */
      return (
        <svg {...common} strokeWidth={1.7}>
          <rect x="4" y="5.5" width="16" height="14" rx="2" />
          <path d="M8 3.5v4M16 3.5v4M4 10h16" />
        </svg>
      );
    case "play":
      /* Material outlined play_circle */
      return (
        <svg {...common} strokeWidth={1.7}>
          <circle cx="12" cy="12" r="8.5" />
          <path d="M10 8.8l6 3.2-6 3.2V8.8z" />
        </svg>
      );
    case "layers":
      return (
        <svg {...common}>
          <path d="M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5M3 17l9 5 9-5" />
        </svg>
      );
    case "headphones":
      return (
        <svg {...common}>
          <path d="M4 14v-2a8 8 0 0 1 16 0v2" />
          <path d="M4 14v4a2 2 0 0 0 2 2h1v-8H6a2 2 0 0 0-2 2zM17 12h1a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-1v-8z" />
        </svg>
      );
    case "pin":
      return (
        <svg {...common}>
          <path d="M12 21s-7-5.2-7-11a7 7 0 0 1 14 0c0 5.8-7 11-7 11z" />
          <circle cx="12" cy="10" r="2.5" />
        </svg>
      );
    case "image":
      return (
        <svg {...common}>
          <rect x="3.5" y="5" width="17" height="14" rx="2" />
          <circle cx="9" cy="10" r="1.6" />
          <path d="M3.5 15.5l4.5-3.5 3.5 2.5 3-2.5 6 4.5" />
        </svg>
      );
    case "shield":
      return (
        <svg {...common}>
          <path d="M12 3l8 3.5v5.2c0 4.4-3.1 7.8-8 9.3-4.9-1.5-8-4.9-8-9.3V6.5L12 3z" />
          <path d="M9.5 12l1.8 1.8L15 10" />
        </svg>
      );
    case "forward":
      return (
        <svg {...common}>
          <path d="M14 8l6 4-6 4V8z" />
          <path d="M4 12h12" />
        </svg>
      );
    case "flag":
      return (
        <svg {...common}>
          <path d="M5 21V4" />
          <path d="M5 5h11l-2 3.5L16 12H5" />
        </svg>
      );
    case "message":
      /* Material outlined chat_bubble_outline */
      return (
        <svg {...common} strokeWidth={1.7}>
          <path d="M5.5 5.5h13A1.5 1.5 0 0 1 20 7v8.5a1.5 1.5 0 0 1-1.5 1.5H9.2L5 20.5V7A1.5 1.5 0 0 1 5.5 5.5z" />
        </svg>
      );
    case "scale":
      return (
        <svg {...common}>
          <path d="M12 3v18M8 21h8M6 8h12" />
          <path d="M6 8l-3 6h6L6 8zM18 8l-3 6h6l-3-6z" />
        </svg>
      );
    case "badge":
      return (
        <svg {...common}>
          <circle cx="12" cy="9" r="4.5" />
          <path d="M8 13.5L6.5 21l5.5-2.5L17.5 21 16 13.5" />
        </svg>
      );
    case "mic":
      return (
        <svg {...common}>
          <rect x="9" y="3" width="6" height="11" rx="3" />
          <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />
        </svg>
      );
    case "key":
      return (
        <svg {...common}>
          <circle cx="8" cy="14" r="3.5" />
          <path d="M11 12.5l8.5-8.5M16.5 4.5l2.5 2.5M15 7.5l1.8 1.8" />
        </svg>
      );
    case "checklist":
      return (
        <svg {...common}>
          <path d="M9 7h11M9 12h11M9 17h11M4.5 7l1.2 1.2L7.5 6M4.5 12l1.2 1.2L7.5 11M4.5 17l1.2 1.2L7.5 16" />
        </svg>
      );
    case "wallet":
      return (
        <svg {...common}>
          <path d="M3.5 7.5h15A2.5 2.5 0 0 1 21 10v8a2.5 2.5 0 0 1-2.5 2.5h-15V7.5z" />
          <path d="M3.5 7.5V6A2.5 2.5 0 0 1 6 3.5h11" />
          <circle cx="16.5" cy="14" r="1.2" />
        </svg>
      );
    case "megaphone":
      /* Material outlined campaign */
      return (
        <svg {...common} strokeWidth={1.7}>
          <path d="M4.5 10.5v3a1.5 1.5 0 0 0 1.5 1.5h1.2l1.8 4.5h2.2l-1.4-4.5H14l5.5-3.8V9.3L14 5.5H7a1.5 1.5 0 0 0-1.5 1.5v1.5H4.5a1 1 0 0 0-1 1z" />
        </svg>
      );
    case "spark":
      return (
        <svg {...common}>
          <path d="M12 3l1.4 5.2L18.5 9 13.4 11.3 12 16.5l-1.4-5.2L5.5 9l5.1-0.8L12 3z" />
          <path d="M18 14l.7 2.3L21 17l-2.3.7L18 20l-.7-2.3L15 17l2.3-.7L18 14z" />
        </svg>
      );
    case "building":
      return (
        <svg {...common}>
          <path d="M4 21h16M6 21V5a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v16" />
          <path d="M9 8h1.5M13.5 8H15M9 12h1.5M13.5 12H15M9 16h1.5M13.5 16H15" />
        </svg>
      );
    case "download":
      return (
        <svg {...common}>
          <path d="M12 4v11M8 11l4 4 4-4M5 19h14" />
        </svg>
      );
    case "map":
      return (
        <svg {...common}>
          <path d="M9 4.5l-5 2v13l5-2 6 2 5-2v-13l-5 2-6-2z" />
          <path d="M9 4.5v13M15 6.5v13" />
        </svg>
      );
    case "tag":
      return (
        <svg {...common}>
          <path d="M3.5 12.5V5.5A2 2 0 0 1 5.5 3.5h7l8 8-7 7-8-8z" />
          <circle cx="8" cy="8" r="1.3" />
        </svg>
      );
    case "settings":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="3" />
          <path d="M12 3.5v2.2M12 18.3v2.2M4.9 6.5l1.6 1.6M17.5 15.9l1.6 1.6M3.5 12h2.2M18.3 12h2.2M4.9 17.5l1.6-1.6M17.5 8.1l1.6-1.6" />
        </svg>
      );
    case "rocket":
      return (
        <svg {...common}>
          <path d="M13.5 4.5c3.5 1.2 6 4.2 6.5 7.5-2.2.2-4.5-.4-6.2-1.8-1.4-1.7-2-4-1.8-6.2 0 .2 1.5.5 1.5.5z" />
          <path d="M10.5 9.5L5 15v3l3-.5 5.5-5.5" />
          <path d="M8 17.5c-1.5.8-3.5 1-4.5 0 0-1 .2-3 1-4.5" />
          <circle cx="14.5" cy="9.5" r="1" />
        </svg>
      );
    case "plug":
      return (
        <svg {...common}>
          <path d="M9 8V3M15 8V3M8 8h8v3a5 5 0 0 1-5 5h0a5 5 0 0 1-5-5V8zM12 16v5" />
        </svg>
      );
    case "scroll":
      return (
        <svg {...common}>
          <path d="M7 4h9a2 2 0 0 1 2 2v12a3 3 0 0 0-3-3H7a2 2 0 0 0-2 2V6a2 2 0 0 1 2-2z" />
          <path d="M7 15h8M9 8h6M9 11.5h5" />
        </svg>
      );
  }
}
