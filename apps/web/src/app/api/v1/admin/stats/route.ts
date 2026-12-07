import { json } from "@/lib/api";
import { wrap } from "@/lib/http";
import { requireStaff } from "@/lib/admin-guard";
import { getDashboardStats } from "@/lib/admin-data";

export const dynamic = "force-dynamic";

export const GET = wrap(async (req) => {
  await requireStaff(req, "dashboard", "view");
  return json(await getDashboardStats());
});
