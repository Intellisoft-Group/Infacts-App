/**
 * Promote SCHEDULED stories / ad campaigns, Desk scheduled pushes, pending auto-push retries.
 * Required every minute — Desk "schedule send" only fires while this job keeps running.
 * Cron example:
 *   * * * * * cd /var/www/infacts/apps/web && npm run jobs:publish-due >> /var/log/infacts-publish.log 2>&1
 * HTTP backup: GET/POST /api/v1/cron/publish-due with Authorization: Bearer $CRON_SECRET
 * When CRON_SECRET is set in .env, CRON_JOB_TOKEN (or --cron-secret=) must match.
 */
import { loadEnvFile } from "../src/lib/load-env";

loadEnvFile();

import { assertCronAllowed } from "../src/lib/cron-guard";
import { publishDueCampaigns } from "../src/lib/campaigns";
import { publishDueStories, retryPendingAutoPushes } from "../src/lib/stories";
import { publishDuePushCampaigns } from "../src/lib/notify";

async function main() {
  assertCronAllowed();
  // Publish first, then Desk schedules, then retry pending — avoid racing auto-push claims.
  const [stories, campaigns] = await Promise.all([
    publishDueStories(),
    publishDueCampaigns(),
  ]);
  const deskPushes = await publishDuePushCampaigns();
  const pushes = await retryPendingAutoPushes();
  console.log(
    `[publish-due] stories=${stories} campaigns=${campaigns} deskPushes=${deskPushes} pendingPushes=${pushes} at ${new Date().toISOString()}`,
  );
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
