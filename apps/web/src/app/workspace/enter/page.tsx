import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getStaffFromCookie } from "@/lib/admin-guard";
import { BrandLockup } from "@/components/Logo";
import LoginForm from "./LoginForm";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Workspace",
  robots: { index: false, follow: false, nocache: true },
};

export default async function StaffEnterPage() {
  const staff = await getStaffFromCookie().catch(() => null);
  if (staff) redirect("/admin");
  return (
    <div className="auth-wrap">
      {/* Shown on ≤900px; desktop brand lives in .auth-art */}
      <header className="auth-brand">
        <BrandLockup size={44} tone="light" subtitle="NEWSROOM" />
      </header>
      <div className="auth-main">
        <section className="auth-art" aria-label="Infacts desk">
          <div className="auth-art-inner">
            <div className="auth-art-brand">
              <BrandLockup size={56} tone="light" subtitle="NEWSROOM" />
            </div>
            <div className="auth-pitch">
              <h1>
                <span className="auth-h1-line">Every story, checked</span>
                <span className="auth-h1-line">before it flips.</span>
              </h1>
              <p>Staff access only.</p>
            </div>
          </div>
        </section>
        <section className="auth-form">
          <Suspense fallback={<div className="auth-card">Loading…</div>}>
            <LoginForm />
          </Suspense>
        </section>
      </div>
      <footer className="auth-footer">
        © {new Date().getFullYear()} <b>Repute Media Group</b>. All rights reserved.
      </footer>
    </div>
  );
}
