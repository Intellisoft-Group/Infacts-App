/**
 * Fetch approved RSS feeds and store new raw ingest items.
 * Cron example:
 *   every 10 minutes: cd /var/www/infacts/apps/web && npx tsx scripts/ingest-feeds.ts >> /var/log/infacts-ingest.log 2>&1
 * HTTP backup: GET /api/v1/cron/ingest-feeds with Bearer CRON_SECRET
 */
import { loadEnvFile } from "../src/lib/load-env";
loadEnvFile();

import { assertCronAllowed } from "../src/lib/cron-guard";
import { ingestDueFeeds } from "../src/lib/ingest/pipeline";

async function main() {
  assertCronAllowed();
  const result = await ingestDueFeeds();
  console.log(`[ingest-feeds] feeds=${result.feeds} created=${result.created} at ${new Date().toISOString()}`);
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
