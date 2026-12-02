import { json } from "@/lib/api";
import { readBody, wrap } from "@/lib/http";
import { audit, requireStaff } from "@/lib/admin-guard";
import { ingestDueFeeds, processPendingIngest } from "@/lib/ingest/pipeline";

export const dynamic = "force-dynamic";

export const POST = wrap(async (req) => {
  const ctx = await requireStaff(req, "automation", "edit");
  const body = await readBody(req);
  const action = String(body.action ?? "");
  if (action === "ingestDue") {
    const result = await ingestDueFeeds();
    await audit(ctx, "automation:ingestDue", "automation", undefined, result);
    return json(result);
  }
  if (action === "processPending") {
    const result = await processPendingIngest();
    await audit(ctx, "automation:processPending", "automation", undefined, result);
    return json(result);
  }
  return json({ error: "Unknown action" }, 422);
});
