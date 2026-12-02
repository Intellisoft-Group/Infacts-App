"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { BrandLockup } from "@/components/Logo";
import { Icon, type IconName } from "@/components/admin/ui";
import { STAFF_LOGIN_PATH } from "@/lib/staff-paths";

export type SideItem = {
  href: string;
  label: string;
  icon: IconName;
  viewOnly: boolean;
  badge?: number;
  query?: [string, string];
};
export type SideGroup = { title: string; items: SideItem[] };

function hrefPath(href: string) {
  return href.split("?")[0];
}

const GHOST_MS = 350;

export default function Sidebar({
  groups,
  who,
  role,
  accountHref,
}: {
  groups: SideGroup[];
  who: { name: string; initials: string };
  role: string;
  accountHref: string;
}) {
  const path = usePathname();
  const sp = useSearchParams();
  const [open, setOpen] = useState(false);
  const [backdropReady, setBackdropReady] = useState(false);
  const openedAt = useRef(0);

  useEffect(() => {
    setOpen(false);
  }, [path]);

  useEffect(() => {
    document.body.classList.toggle("nav-open", open);
    return () => document.body.classList.remove("nav-open");
  }, [open]);

  useEffect(() => {
    if (!open) {
      setBackdropReady(false);
      return;
    }
    openedAt.current = Date.now();
    const t = window.setTimeout(() => setBackdropReady(true), GHOST_MS);
    return () => window.clearTimeout(t);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeNav();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  function closeNav() {
    if (Date.now() - openedAt.current < GHOST_MS) return;
    setOpen(false);
  }

  function openNav() {
    openedAt.current = Date.now();
    setOpen(true);
  }

  const all = groups.flatMap((g) => g.items);
  const matches = all.filter((it) => {
    const p = hrefPath(it.href);
    const pathOk = p === "/admin" ? path === "/admin" : path === p || path.startsWith(p + "/");
    if (!pathOk) return false;
    if (it.query) return sp.get(it.query[0]) === it.query[1];
    if (!it.query && all.some((o) => hrefPath(o.href) === p && o.query && sp.get(o.query[0]) === o.query[1])) {
      return false;
    }
    return true;
  });
  const queryHit = matches.find((m) => m.query);
  const best =
    queryHit ??
    matches
      .filter((m) => !(hrefPath(m.href) === "/admin/posts" && path.startsWith("/admin/posts/")))
      .sort((a, b) => hrefPath(b.href).length - hrefPath(a.href).length)[0];

  const nav = (
    <>
      <div className="sidebar-head">
        <Link href="/admin" className="brand" onClick={() => setOpen(false)}>
          <BrandLockup size={34} tone="light" subtitle="Newsroom console" />
        </Link>
        <button type="button" className="sidebar-close" aria-label="Close menu" onClick={() => setOpen(false)}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
        </button>
      </div>
      {groups.map((g) => (
        <div key={g.title} className="nav-group">
          <span className="nav-title">{g.title}</span>
          {g.items.map((it) => (
            <Link
              key={it.href}
              href={it.href}
              className={`nav-link${best === it ? " active" : ""}`}
              aria-current={best === it ? "page" : undefined}
              onClick={() => setOpen(false)}
            >
              <span className="nav-link-main">
                <span className="nav-icon">
                  <Icon name={it.icon} size={16} />
                </span>
                <span className="nav-label">{it.label}</span>
              </span>
              <span className="nav-end">
                {it.viewOnly && <span className="nav-view">VIEW</span>}
                {!it.viewOnly && it.badge ? <span className="nav-count">{it.badge}</span> : null}
              </span>
            </Link>
          ))}
        </div>
      ))}
      <Link href={accountHref} className="nav-account" aria-label="My account" onClick={() => setOpen(false)}>
        <span className="nav-avatar">{who.initials}</span>
        <span className="nav-who">
          <b>{who.name}</b>
          <span>{role}</span>
        </span>
        <span className="nav-account-chevron" aria-hidden="true">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
            <path d="M9 6l6 6-6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      </Link>
    </>
  );

  return (
    <>
      <header className="topbar">
        <Link href="/admin" className="topbar-brand">
          <BrandLockup size={28} tone="dark" />
        </Link>
        <div className="topbar-actions">
          <Link href={accountHref} className="topbar-avatar" aria-label="My account">
            {who.initials}
          </Link>
          <button
            type="button"
            className={`nav-toggle${open ? " is-open" : ""}`}
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (open) {
                setOpen(false);
              } else {
                openNav();
              }
            }}
          >
            <span />
            <span />
            <span />
          </button>
        </div>
      </header>

      <div
        className={`sidebar-backdrop${open ? " show" : ""}${backdropReady ? " ready" : ""}`}
        onClick={closeNav}
        aria-hidden={!open}
      />

      <aside className={`sidebar${open ? " open" : ""}`} aria-label="Admin navigation">
        {nav}
      </aside>
    </>
  );
}

export function SignOut({ className = "btn" }: { className?: string }) {
  const router = useRouter();
  return (
    <button
      className={className}
      onClick={async () => {
        await fetch("/api/v1/auth/logout", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
        router.push(STAFF_LOGIN_PATH);
        router.refresh();
      }}
    >
      Sign out
    </button>
  );
}
