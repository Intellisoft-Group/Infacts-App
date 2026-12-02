import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getStaffFromCookie } from "@/lib/admin-guard";
import { BrandLockup } from "@/components/Logo";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Infacts",
  description: "Short local news from Repute Media Group. Read in the Infacts app.",
  robots: { index: false, follow: false },
};

const PLAY =
  process.env.NEXT_PUBLIC_PLAY_STORE_URL ||
  "https://play.google.com/store/apps/details?id=com.infacts.reader";

/** Desk host root: public landing for guests; signed-in staff go to /admin. */
export default async function Home() {
  const staff = await getStaffFromCookie().catch(() => null);
  if (staff) redirect("/admin");

  return (
    <main className="desk-public">
      <div className="desk-public-card">
        <BrandLockup size={44} tone="dark" subtitle="NEWS" />
        <h1>Short news you can finish in a minute.</h1>
        <p>
          Infacts is a product of Repute Media Group. Reading happens in the mobile app —
          this host is for the newsroom and shared story links.
        </p>
        <div className="desk-public-actions">
          <a className="desk-public-primary" href={PLAY}>
            Download from Play Store
          </a>
        </div>
        <p className="desk-public-foot">
          © {new Date().getFullYear()} Repute Media Private Limited
        </p>
      </div>
    </main>
  );
}
