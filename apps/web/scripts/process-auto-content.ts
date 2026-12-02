/**
 * Process pending auto-ingest items into immediately-due SCHEDULED stories (rate via publish-due).
 * Cron: every 2 minutes → npm run jobs:process-auto-content
 * Batch size: PROCESS_AUTO_LIMIT (default 60).
 * HTTP backup: GET /api/v1/cron/process-auto-content with Bearer CRON_SECRET
 */
import { loadEnvFile } from "../src/lib/load-env";
loadEnvFile();

import { assertCronAllowed } from "../src/lib/cron-guard";
import { processPendingIngest } from "../src/lib/ingest/pipeline";

async function main() {
  assertCronAllowed();
  const result = await processPendingIngest();
  console.log(
    `[process-auto-content] queued=${result.queued} processed=${result.processed} at ${new Date().toISOString()}`,
  );
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
