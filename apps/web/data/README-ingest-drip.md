# Auto news drip (steady publish)

Consistency comes from a **rate cap**, not pre-timed go-live slots.

## Flow

1. **Ingest** — pull RSS / sitemaps into `IngestItem`.
2. **Process** (`jobs:process-auto-content`) — build story as **`SCHEDULED`** with **`scheduledAt = now`** (immediately due). Batch **60**/run.
3. **Publish** (`jobs:publish-due` every minute) — promote up to **`PUBLISH_DUE_LIMIT` (5) per language** (en/te/hi/ta/kn) → **`PUBLISHED`**, then FCM.

When backlog exists across all five languages, output is up to ~**25 publishes / minute** (5 × 5). New autos do not wait on a future slot chain.

## Env

| Variable | Default | Role |
|----------|---------|------|
| `PUBLISH_DUE_LIMIT` | `5` | Max SCHEDULED → PUBLISHED **per language** per publish-due run |
| `AUTO_PUBLISH_GAP_SEC` | `12` | Legacy; unused for new autos (kept for digest soft throttle helpers) |

## One-shot: pull backlog to now

```bash
npx tsx scripts/reschedule-auto-drip.ts          # dry-run
npx tsx scripts/reschedule-auto-drip.ts --apply  # all SCHEDULED AUTO_RSS → scheduledAt=now
```

## Cron

```bash
* * * * * cd /var/www/infacts/apps/web && npm run jobs:publish-due >> /var/log/infacts-publish.log 2>&1
```

`publish-due` loads `.env` itself (Admin SDK / DB). It also retries pending `auto-push-*` campaigns when FCM previously failed.
