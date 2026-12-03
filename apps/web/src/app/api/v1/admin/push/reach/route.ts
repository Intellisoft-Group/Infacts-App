import { json } from "@/lib/api";
import { str, wrap } from "@/lib/http";
import { requireStaff } from "@/lib/admin-guard";
import { countPushAudience } from "@/lib/notify";

export const dynamic = "force-dynamic";

/** GET /api/v1/admin/push/reach?audience=all|loc:<locationId> */
export const GET = wrap(async (req) => {
  await requireStaff(req, "push", "view");
  const audience = str(new URL(req.url).searchParams.get("audience") ?? undefined, 80) || "all";
  const readers = await countPushAudience(audience);
  return json({ audience, readers });
});
