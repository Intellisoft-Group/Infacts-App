import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getStaffFromCookie } from "@/lib/admin-guard";
import { HomeLanding } from "@/components/marketing/HomeLanding";

export const dynamic = "force-dynamic";

const PLAY =
  process.env.NEXT_PUBLIC_PLAY_STORE_URL ||
  "https://play.google.com/store/apps/details?id=com.infacts.reader";

function hostName(host: string) {
  return host.split(":")[0]?.toLowerCase() || "";
}

function isMarketingHost(host: string) {
  const h = hostName(host);
  return h === "infacts.net" || h === "www.infacts.net";
}

/** Staff portal host — only here do we send signed-in users into Desk. */
function isDeskHost(host: string) {
  const h = hostName(host);
  return (
    h === "desk.infacts.net" ||
    h === "localhost" ||
    h === "127.0.0.1" ||
    h.endsWith(".localhost")
  );
}

/** Public app homepage on marketing hosts; desk host sends staff to /desk. */
export async function generateMetadata(): Promise<Metadata> {
  const host = (await headers()).get("host") || "";
  const marketing = isMarketingHost(host);
  return {
    title: "Infacts — Short local news | Repute Media Group",
    description:
      "Infacts is a Repute Media Private Limited publication: short, fact-checked local news for India. Download the Android app on Google Play.",
    applicationName: "Infacts",
    robots: marketing
      ? { index: true, follow: true }
      : { index: false, follow: false, nocache: true, noarchive: true, nosnippet: true },
  };
}

export default async function Home() {
  const host = (await headers()).get("host") || "";

  // Marketing homepage never opens Desk / staff tools — even if a staff cookie is present.
  if (isMarketingHost(host)) {
    return <HomeLanding playUrl={PLAY} />;
  }

  if (isDeskHost(host)) {
    const staff = await getStaffFromCookie().catch(() => null);
    if (staff) redirect("/desk");
  }

  return <HomeLanding playUrl={PLAY} />;
}
