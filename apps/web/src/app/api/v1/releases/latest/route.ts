import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";
import { ApiError, str, wrap } from "@/lib/http";

export const dynamic = "force-dynamic";

const PLATFORMS = new Set(["android", "ios", "web"]);

/** Public latest AppRelease for Reader launch checks (no auth). */
export const GET = wrap(async (req) => {
  const platform = str(new URL(req.url).searchParams.get("platform") ?? undefined, 20)?.toLowerCase();
  if (!platform || !PLATFORMS.has(platform)) {
    throw new ApiError("platform must be android, ios, or web", 400);
  }

  const row = await prisma.appRelease.findFirst({
    where: { platform },
    orderBy: [{ buildNumber: "desc" }, { publishedAt: "desc" }],
  });

  if (!row) return json({ release: null });

  return json({
    release: {
      platform: row.platform,
      version: row.version,
      buildNumber: row.buildNumber,
      forceUpdate: row.forceUpdate,
      notes: row.notes,
      storeUrl: row.storeUrl,
      publishedAt: row.publishedAt.toISOString(),
    },
  });
});
