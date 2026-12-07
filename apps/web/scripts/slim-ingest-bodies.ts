/**
 * One-shot: clear rawBody/rawSummary/sourcePayload on processed ingest rows.
 * Keeps fingerprint + URLs for dedupe.
 *
 *   cd apps/web && npx tsx scripts/slim-ingest-bodies.ts
 *   cd apps/web && npx tsx scripts/slim-ingest-bodies.ts --limit=1000
 */
import { slimStaleIngestBodies } from "../src/lib/ingest/slim";

async function main() {
  const arg = process.argv.find((a) => a.startsWith("--limit="));
  const limit = arg ? Number(arg.slice("--limit=".length)) : 2000;
  let total = 0;
  for (let i = 0; i < 50; i += 1) {
    const batch = await slimStaleIngestBodies(Number.isFinite(limit) ? limit : 2000);
    total += batch.slimmed;
    console.log(`[slim] batch scanned=${batch.scanned} slimmed=${batch.slimmed}`);
    if (batch.slimmed === 0) break;
  }
  console.log(`[ok] slimmed ${total} ingest row(s)`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
