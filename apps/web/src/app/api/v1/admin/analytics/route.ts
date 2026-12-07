import { json } from "@/lib/api";
import { int, wrap } from "@/lib/http";
import { requireStaff } from "@/lib/admin-guard";
import { getAnalytics } from "@/lib/admin-data";

export const dynamic = "force-dynamic";

export const GET = wrap(async (req) => {
  await requireStaff(req, "analytics", "view");
  const days = int(new URL(req.url).searchParams.get("days"), 14, 1, 90);
  return json(await getAnalytics(days));
});
