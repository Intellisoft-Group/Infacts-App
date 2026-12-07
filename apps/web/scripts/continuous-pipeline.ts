/**
 * Continuous feed pipeline (PM2 long-running worker).
 * Loop: ingest due feeds → summarize small batch → publish-due → short sleep.
 *
 *   cd apps/web && npm run jobs:continuous-pipeline
 *   pm2: infacts-pipeline in deploy/pm2/ecosystem.config.cjs
 *
 * Env:
 *   FEED_INGEST_LIMIT=12
 *   FEED_PROCESS_LIMIT=5
 *   FEED_LOOP_BUSY_MS=3000
 *   FEED_LOOP_IDLE_MS=15000
 *   FEED_MIN_POLL_MINUTES=2  (boot: clamp active feeds to this)
 */
import { loadEnvFile } from "../src/lib/load-env";

loadEnvFile();

import { assertCronAllowed } from "../src/lib/cron-guard";
import { publishDueCampaigns } from "../src/lib/campaigns";
import { ingestDueFeeds, processPendingIngest } from "../src/lib/ingest/pipeline";
import { prisma } from "../src/lib/prisma";
import { publishDueStories, retryPendingAutoPushes } from "../src/lib/stories";
import { publishDuePushCampaigns } from "../src/lib/notify";

function envInt(name: string, fallback: number) {
  const raw = Number(process.env[name] || "");
  if (!Number.isFinite(raw) || raw <= 0) return fallback;
  return Math.floor(raw);
}

function sleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

let stopping = false;

async function clampPollMinutes() {
  const floor = envInt("FEED_MIN_POLL_MINUTES", 2);
  const result = await prisma.sourceFeed.updateMany({
    where: { active: true, pollMinutes: { gt: floor } },
    data: { pollMinutes: floor },
  });
  if (result.count) {
    console.log(`[pipeline] clamped pollMinutes→${floor} on ${result.count} active feed(s)`);
  }
}

async function runTick() {
  const ingestLimit = envInt("FEED_INGEST_LIMIT", 12);
  const processLimit = envInt("FEED_PROCESS_LIMIT", 5);

  let ingestFeeds = 0;
  let ingestCreated = 0;
  let processQueued = 0;
  let processDone = 0;
  let stories = 0;
  let campaigns = 0;
  let deskPushes = 0;
  let pendingPushes = 0;

  try {
    const ing = await ingestDueFeeds(ingestLimit);
    ingestFeeds = ing.feeds;
    ingestCreated = ing.created;
  } catch (e) {
    console.error("[pipeline] ingest failed", (e as Error).message);
  }

  try {
    const proc = await processPendingIngest(processLimit);
    processQueued = proc.queued;
    processDone = proc.processed;
  } catch (e) {
    console.error("[pipeline] process failed", (e as Error).message);
  }

  try {
    const [s, c] = await Promise.all([publishDueStories(), publishDueCampaigns()]);
    stories = s;
    campaigns = c;
    deskPushes = await publishDuePushCampaigns();
    pendingPushes = await retryPendingAutoPushes();
  } catch (e) {
    console.error("[pipeline] publish failed", (e as Error).message);
  }

  const busy =
    ingestFeeds > 0 ||
    ingestCreated > 0 ||
    processQueued > 0 ||
    processDone > 0 ||
    stories > 0 ||
    campaigns > 0 ||
    deskPushes > 0 ||
    pendingPushes > 0;

  console.log(
    `[pipeline] ingest feeds=${ingestFeeds} created=${ingestCreated} ` +
      `process queued=${processQueued} done=${processDone} ` +
      `publish stories=${stories} campaigns=${campaigns} deskPushes=${deskPushes} pendingPushes=${pendingPushes} ` +
      `busy=${busy ? 1 : 0} at ${new Date().toISOString()}`,
  );

  return busy;
}

async function main() {
  assertCronAllowed();
  await clampPollMinutes();
  console.log(
    `[pipeline] start ingestLimit=${envInt("FEED_INGEST_LIMIT", 12)} ` +
      `processLimit=${envInt("FEED_PROCESS_LIMIT", 5)} ` +
      `busyMs=${envInt("FEED_LOOP_BUSY_MS", 3000)} idleMs=${envInt("FEED_LOOP_IDLE_MS", 15000)}`,
  );

  while (!stopping) {
    let busy = false;
    try {
      busy = await runTick();
    } catch (e) {
      console.error("[pipeline] tick crashed", e);
    }
    if (stopping) break;
    const wait = busy ? envInt("FEED_LOOP_BUSY_MS", 3000) : envInt("FEED_LOOP_IDLE_MS", 15000);
    await sleep(wait);
  }

  console.log("[pipeline] stopped");
  await prisma.$disconnect().catch(() => undefined);
}

function requestStop(signal: string) {
  if (stopping) return;
  stopping = true;
  console.log(`[pipeline] ${signal} — finishing current tick then exit`);
}

process.on("SIGINT", () => requestStop("SIGINT"));
process.on("SIGTERM", () => requestStop("SIGTERM"));

main().catch(async (e) => {
  console.error(e);
  await prisma.$disconnect().catch(() => undefined);
  process.exit(1);
});
