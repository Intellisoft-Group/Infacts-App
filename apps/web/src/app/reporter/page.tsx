import type { Metadata } from "next";
import { BrandLockup } from "@/components/Logo";

export const metadata: Metadata = {
  title: "Infacts Reporter",
  description: "Download the Infacts Reporter app to apply, go on duty, and post news.",
};

const PLAY =
  "https://play.google.com/store/apps/details?id=com.infacts.reporter";
const APP_STORE = "https://apps.apple.com/app/id0000000000";

/** Public landing for opening / installing the Reporter app from Reader. */
export default function ReporterLandingPage() {
  return (
    <main
      style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "32px 20px",
        background:
          "radial-gradient(1200px 600px at 20% -10%, #fdeeea 0%, transparent 55%), #f7f7f8",
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: 440,
          background: "#fff",
          borderRadius: 20,
          padding: "28px 24px 32px",
          border: "1px solid var(--line, #e8e8ea)",
          boxShadow: "0 18px 40px rgba(20, 22, 28, 0.06)",
        }}
      >
        <BrandLockup size={40} tone="dark" subtitle="Reporter" />
        <h1
          style={{
            margin: "22px 0 8px",
            fontSize: 26,
            lineHeight: 1.2,
            fontWeight: 700,
            color: "var(--ink, #14161c)",
          }}
        >
          Post news in the Reporter app
        </h1>
        <p style={{ margin: 0, fontSize: 15, lineHeight: 1.55, color: "#5c6370" }}>
          Apply once, go on duty, and earn for published stories. The Reader app is for
          reading — reporting happens in Infacts Reporter.
        </p>
        <p
          style={{
            margin: "14px 0 0",
            fontSize: 13,
            color: "#8a919c",
          }}
        >
          Package: <code>com.infacts.reporter</code>
        </p>
        <div style={{ display: "grid", gap: 10, marginTop: 24 }}>
          <a
            href={PLAY}
            style={{
              display: "block",
              textAlign: "center",
              textDecoration: "none",
              background: "var(--brand, #e8452c)",
              color: "#fff",
              fontWeight: 700,
              fontSize: 15,
              borderRadius: 14,
              padding: "14px 16px",
            }}
          >
            Get on Google Play
          </a>
          <a
            href={APP_STORE}
            style={{
              display: "block",
              textAlign: "center",
              textDecoration: "none",
              background: "#14161c",
              color: "#fff",
              fontWeight: 700,
              fontSize: 15,
              borderRadius: 14,
              padding: "14px 16px",
            }}
          >
            Get on the App Store
          </a>
        </div>
        <p
          style={{
            margin: "18px 0 0",
            fontSize: 12.5,
            lineHeight: 1.45,
            color: "#8a919c",
            textAlign: "center",
          }}
        >
          Store listings may still be coming soon. Install the Reporter build from your
          team if you already have it.
        </p>
      </div>
    </main>
  );
}
