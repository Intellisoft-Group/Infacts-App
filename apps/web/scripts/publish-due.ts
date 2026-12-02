/**
 * Promote SCHEDULED stories and ad campaigns whose time has arrived.
 * Cron example (every minute):
 *   * * * * * cd /var/www/infacts/apps/web && npm run jobs:publish-due >> /var/log/infacts-publish.log 2>&1
 * When CRON_SECRET is set in .env, CRON_JOB_TOKEN (or --cron-secret=) must match.
 */
import { loadEnvFile } from "../src/lib/load-env";

loadEnvFile();

import { assertCronAllowed } from "../src/lib/cron-guard";
import { publishDueCampaigns } from "../src/lib/campaigns";
import { publishDueStories, retryPendingAutoPushes } from "../src/lib/stories";

async function main() {
  assertCronAllowed();
  // Publish first, then retry pending — avoid racing the same auto-push claim.
  const [stories, campaigns] = await Promise.all([
    publishDueStories(),
    publishDueCampaigns(),
  ]);
  const pushes = await retryPendingAutoPushes();
  console.log(
    `[publish-due] stories=${stories} campaigns=${campaigns} pendingPushes=${pushes} at ${new Date().toISOString()}`,
  );
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
