import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/**
 * Desk host only: refuse known search / AI crawlers.
 * Real browsers are never blocked. Empty UA is allowed (privacy tools).
 * Returns 403 for bots — never hangs (cannot cause nginx 504).
 *
 * Marketing hosts (www / apex): public homepage only — never serve Desk,
 * workspace login, or other staff/insider routes.
 */
const BLOCKED_UA =
  /googlebot|bingbot|duckduckbot|baiduspider|yandexbot|slurp|facebookbot|meta-externalagent|gptbot|chatgpt-user|google-extended|google-cloudvertexbot|anthropic|claudebot|claude-web|ccbot|bytespider|perplexitybot|amazonbot|applebot-extended|cohere-ai|diffbot|imagesiftbot|omgilibot|\bomgili\b|youbot|petalbot|semrushbot|ahrefsbot|\bdotbot\b|mj12bot|seznambot|sogou|exabot|ia_archiver|archive\.org_bot|rogerbot|seobility|screaming frog|dataforseo|serpstat|majestic|turnitin|iaskspider|ai2bot|timpibot|webz\.io/i;

/** Social link-preview bots needed for share cards. */
const ALLOW_UA =
  /facebookexternalhit|facebot|twitterbot|linkedinbot|slackbot|discordbot|whatsapp|telegrambot|embedly|quora link preview|pinterest|redditbot|vkshare|iframely/i;

const ROBOTS = "noindex, nofollow, noarchive, nosnippet, noimageindex";

function hostName(host: string) {
  return host.toLowerCase().split(":")[0] || "";
}

function isDeskHost(host: string) {
  const h = hostName(host);
  return h === "desk.infacts.net" || h === "localhost" || h === "127.0.0.1" || h.endsWith(".localhost");
}

function isMarketingHost(host: string) {
  const h = hostName(host);
  return h === "infacts.net" || h === "www.infacts.net";
}

/** Staff / insider surfaces that must not appear on the public marketing host. */
function isStaffPath(pathname: string) {
  return (
    pathname === "/desk" ||
    pathname.startsWith("/desk/") ||
    pathname === "/workspace" ||
    pathname.startsWith("/workspace/") ||
    pathname === "/admin" ||
    pathname.startsWith("/admin/") ||
    pathname === "/login" ||
    pathname.startsWith("/login/")
  );
}

function forbid() {
  return new NextResponse("Forbidden", {
    status: 403,
    headers: {
      "X-Robots-Tag": ROBOTS,
      "Cache-Control": "no-store",
    },
  });
}

export function middleware(req: NextRequest) {
  const host = req.headers.get("host") || "";
  const { pathname } = req.nextUrl;

  // Public marketing site: homepage + static only — bounce Desk/insider URLs home.
  if (isMarketingHost(host) && isStaffPath(pathname)) {
    const url = req.nextUrl.clone();
    url.pathname = "/";
    url.search = "";
    return NextResponse.redirect(url, 302);
  }

  if (!isDeskHost(host)) return NextResponse.next();

  const ua = req.headers.get("user-agent") || "";
  if (ua && ALLOW_UA.test(ua)) {
    const res = NextResponse.next();
    res.headers.set("X-Robots-Tag", ROBOTS);
    return res;
  }

  if (ua && BLOCKED_UA.test(ua)) return forbid();

  const res = NextResponse.next();
  res.headers.set("X-Robots-Tag", ROBOTS);
  return res;
}

export const config = {
  matcher: [
    /*
     * Skip Next internals, health, and common static files.
     * robots/favicon still get X-Robots-Tag via next() when hit.
     */
    "/((?!_next/static|_next/image|api/v1/health|favicon\\.ico|.*\\.(?:png|jpg|jpeg|gif|webp|svg|ico)$).*)",
  ],
};
