import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async redirects() {
    return [
      // Legacy desk console paths → /desk (bookmarks, emails)
      { source: "/admin", destination: "/desk", permanent: true },
      { source: "/admin/:path*", destination: "/desk/:path*", permanent: true },
    ];
  },
};

export default nextConfig;
