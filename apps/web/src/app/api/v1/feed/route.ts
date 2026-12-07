import { json } from "@/lib/api";
import { currentUser, int, str, wrap } from "@/lib/http";
import { buildFeed } from "@/lib/feed";

export const dynamic = "force-dynamic";

export const GET = wrap(async (req) => {
  const sp = new URL(req.url).searchParams;
  const user = await currentUser(req);
  // Prefer explicit ?locationId= (guest / pre-sync) then authenticated profile place.
  const locationId =
    str(sp.get("locationId") ?? undefined, 64) || user?.locationId || undefined;
  const feed = await buildFeed({
    userId: user?.id,
    locationId,
    page: int(sp.get("page"), 1, 0, 10_000) || 1,
    date: str(sp.get("date") ?? undefined, 10),
    category: str(sp.get("category") ?? undefined, 60),
    language: str(sp.get("language") ?? undefined, 5),
  });
  return json(feed);
});
