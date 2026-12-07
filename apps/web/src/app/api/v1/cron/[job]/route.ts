import { json } from "@/lib/api";
import { ApiError, wrap } from "@/lib/http";
import { publishDueStories, retryPendingAutoPushes } from "@/lib/stories";
import { ingestDueFeeds, processPendingIngest } from "@/lib/ingest/pipeline";
import { flushPendingStoryDigests, publishDuePushCampaigns } from "@/lib/notify";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const JOBS = new Set(["publish-due", "ingest-feeds", "process-auto-content"]);

function assertHttpCron(req: Request) {
  const expected = (process.env.CRON_SECRET || "").trim();
  if (!expected) {
    throw new ApiError("CRON_SECRET is not configured on the server", 503);
  }
  const header = (req.headers.get("authorization") || "").trim();
  const bearer = header.toLowerCase().startsWith("bearer ")
    ? header.slice(7).trim()
    : "";
  const fromQuery = new URL(req.url).searchParams.get("token")?.trim() || "";
  const got = bearer || fromQuery;
  if (!got || got !== expected) {
    throw new ApiError("Unauthorized cron request", 401);
  }
}

/**
 * HTTP cron backup for Hostinger URL cron / external pingers.
 * GET|POST /api/v1/cron/{publish-due|ingest-feeds|process-auto-content}
 * Auth: Authorization: Bearer $CRON_SECRET  or  ?token=$CRON_SECRET
 */
async function run(req: Request, ctx: { params: Promise<{ job: string }> }) {
  assertHttpCron(req);
  const { job } = await ctx.params;
  if (!JOBS.has(job)) throw new ApiError(`Unknown cron job: ${job}`, 404);

  if (job === "publish-due") {
    const published = await publishDueStories();
    await flushPendingStoryDigests().catch(() => {});
    const deskPushes = await publishDuePushCampaigns().catch((e) => {
      console.error("[cron] publishDuePushCampaigns failed", e);
      return 0;
    });
    const pushRetry = await retryPendingAutoPushes().catch(() => 0);
    return json({
      ok: true,
      job,
      published,
      deskPushes,
      pushRetry,
      at: new Date().toISOString(),
    });
  }
  if (job === "ingest-feeds") {
    const result = await ingestDueFeeds();
    return json({ ok: true, job, ...result, at: new Date().toISOString() });
  }
  const result = await processPendingIngest();
  return json({ ok: true, job, ...result, at: new Date().toISOString() });
}

export const GET = wrap(run);
export const POST = wrap(run);
