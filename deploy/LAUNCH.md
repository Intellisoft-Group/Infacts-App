# Must-have to deploy and launch Infacts now

Lean launch for **zero / low users**. Only pay for what blocks going live.

Full VPS steps: [HOSTINGER.md](HOSTINGER.md) (Infacts-only layout; same VPS can host other apps later).  
Hostname map: [DOMAINS.md](DOMAINS.md).  
Preflight: from `apps/web` run `npm run check:launch`.

## Must have (launch blockers)

| Item | Why |
|------|-----|
| **Hostinger VPS** (**KVM 4** recommended: 4 vCPU / 16 GB) + DNS | Runs Next.js desk + API; see [HOSTINGER.md](HOSTINGER.md)#sizing--hostinger-kvm-4 |
| **PostgreSQL** on that VPS | All data |
| **Node 20**, Nginx + HTTPS (Certbot), PM2 | Serve `apps/web` securely |
| **Strong secrets** in `.env` | `JWT_SECRET`, `JWT_REFRESH_SECRET`, `CAPTCHA_SECRET`, admin password |
| **`NEXT_PUBLIC_APP_URL=https://desk.infacts.net`** | Staff portal only |
| **`NEXT_PUBLIC_SHARE_URL=https://read.infacts.net`** | Public shared news cards `/s/{id}` |
| **`MEDIA_ROOT`** writable **or Bunny** | Story images (Bunny better; local disk OK for tiny launch) |
| **Build + seed** | `prisma db push`, `db:seed`, `npm run build` |
| **Cron: publish-due** (every minute) | Scheduled stories go live **and** Desk scheduled pushes fire (`publishDuePushCampaigns`). Without this cron, scheduled FCM stays queued. |
| **Flutter → `https://api.infacts.net`** | `--dart-define=NEXT_PUBLIC_API_URL=https://api.infacts.net` |
| **Full places import** (`db:import-places-all -- --fresh`) | National towns/villages + GPS nearest; `db:seed` alone is only a tiny AP demo tree |

## Hostnames (`infacts.net`)

| Hostname | Who | Role |
|----------|-----|------|
| **`desk.infacts.net`** | Staff | Admin / desk portal (not public share) |
| **`read.infacts.net`** | Public | Shared short-news cards `/s/{id}` |
| **`api.infacts.net`** | Apps | `/api/v1` (same Next.js process) |
| **`cdn.infacts.net`** | Everyone | Bunny media |
| **`www.infacts.net`** | Public | Marketing (optional day 1) |

## Should have soon (not day-1 blockers)

| Item | When |
|------|------|
| **Bunny Storage + CDN** (`cdn.infacts.net`) | As soon as you upload real photos/videos |
| **Redis** | Queues/jobs healthier on VPS |
| **Cloudflare** (free) in front of site | Basic DDoS / DNS |
| **Firebase FCM** (Admin SDK JSON on VPS) | Desk push / breaking alerts on phones |
| **Sarvam AI** (`SARVAM_API_KEY` on VPS) | Required for auto-ingest cards (`sarvam-105b`; no heuristic) |

## Can wait

| Item | Wait until |
|------|------------|
| **MSG91 SMS** | Real phone OTP (`AUTH_OTP_ENABLED=true`) |
| **Payouts (Cashfree/RazorpayX)** | Paying reporters |
| **Google Maps / any maps API** | Pin picker or map on story |
| **Weekly payouts cron** | Money features live |

## Soft-launch `.env` notes

```env
NEXT_PUBLIC_APP_URL="https://desk.infacts.net"
NEXT_PUBLIC_SHARE_URL="https://read.infacts.net"
AUTH_OTP_ENABLED="false"
BUNNY_CDN_URL="https://cdn.infacts.net"
```

Flutter / Android Studio:

- Apps **default** to `https://api.infacts.net` (Run/Build APK needs no dart-define for production).
- Explicit:

```bash
cd apps/reader   # or apps/reporter
flutter clean && flutter pub get
flutter build apk --dart-define=NEXT_PUBLIC_API_URL=https://api.infacts.net
```

- Local Next.js on host (emulator): `--dart-define=NEXT_PUBLIC_API_URL=http://10.0.2.2:3000`

### Bunny (best performance)

1. Infacts **Storage** zone (Edge SSD is fine).
2. **Pull Zone = Standard** with Asia & Oceania on.
3. Custom hostname **`cdn.infacts.net`** on the Pull Zone.
4. Set `BUNNY_STORAGE_ZONE`, `BUNNY_STORAGE_API_KEY`, `BUNNY_STORAGE_HOST`, `BUNNY_CDN_URL`.

### Hostinger checklist

Follow [HOSTINGER.md](HOSTINGER.md): Postgres, Node 20, Nginx for **desk + api**, Certbot, PM2, seed, cron `publish-due`.

## Remaining ops (post-code)

Do these on the live VPS / DNS / Bunny console — not in the repo:

| Step | Command / action |
|------|------------------|
| **1. Pull + schema** | `cd /var/www/infacts && git fetch origin && git reset --hard origin/main && cd apps/web && npm ci && npx prisma generate && npm run db:fix-location-level && npx prisma db push && npm run build && pm2 restart infacts-web --update-env` (renames legacy `TOWN` → `LOCALITY` before push) |
| **2. Full India places** | From `apps/web` in `tmux`/`screen` (wipe+rebuild): `npm run db:reset-articles -- --apply` then `npm run db:import-places-all -- --fresh` (includes LGD villages + dedupe; see [apps/web/data/README-locations.md](../apps/web/data/README-locations.md)). Do **not** omit `--fresh` for a full hierarchy rebuild. |
| **3. DNS** | Confirm A `desk` + `api` → VPS; CNAME `cdn` → Bunny pull zone; Certbot for desk+api ([DOMAINS.md](DOMAINS.md)) |
| **4. Bunny media** | Storage zone + Standard Pull Zone (Asia/Oceania); hostname `cdn.infacts.net`; set `BUNNY_STORAGE_ZONE`, `BUNNY_STORAGE_API_KEY`, `BUNNY_STORAGE_HOST`, `BUNNY_CDN_URL` in VPS `.env` then `pm2 restart … --update-env` |
| **5. Smoke** | Desk login + Posts/Review; Reader feed loads; place search / GPS nearest after full places import (step 2). Tips UI removed (API returns 410). |
| **6. Remove demo posts** | After pull: `cd apps/web && npm run db:cleanup-demo -- --apply` (dry-run without `--apply`). Strips Bestavaripeta seed demos / seed reporter / smoke ads leftovers; keeps ingest + brand media. Do **not** use `db:reset-articles` for this. |
| **7. FCM push (required for phone alerts)** | Copy Firebase **Admin SDK** JSON to `apps/web/secrets/firebase-adminsdk.json` on the VPS (gitignored; `project_id` must match Reader `google-services.json`, e.g. `infacts-app`). Restart: `pm2 restart infacts-web --update-env`. Verify: `ls secrets/firebase-adminsdk.json`, `npm run check:launch`, open Reader once (allow notifications) then count `FcmToken` rows, publish a story and watch `pm2 logs infacts-web \| grep '\[fcm\]'` for `afterPublish` / not `config missing`. |
| **8. Nipun News (Telugu AP/TS)** | After pull: `cd apps/web && npm run db:seed-nipunnews` then `npm run jobs:ingest-feeds && npm run jobs:process-auto-content`. Needs `SARVAM_API_KEY` for card summaries. |
| **8c. NTV (Telugu sections)** | After pull: `cd apps/web && npm run db:seed-ntv` then `npm run jobs:ingest-feeds && npm run jobs:process-auto-content`. AP/TS/national/intl/movies/sports/business/tech/lifestyle; `autoPublish=true`, `attachSourceUrl=false` (no Read full story). Needs `SARVAM_API_KEY`. |
| **8d. Repute Today (English sections)** | After pull: `cd apps/web && npm run db:seed-reputetoday` then ingest/process. Business/Entertainment/Lifestyle/World/Politics/Sports/Technology; `language=en`, `autoPublish=true`, `attachSourceUrl=true` (Read full story — this publisher only). |
| **8b. TV9 Network (news-sitemaps)** | After pull: `cd apps/web && npm run db:seed-tv9` (te/hi/ta/en News9/kn) then `npm run jobs:ingest-feeds && npm run jobs:process-auto-content`. Google News sitemaps; needs `SARVAM_API_KEY`. Autos drip via immediately-due `SCHEDULED` + minute `publish-due` (~5 per language / min via `PUBLISH_DUE_LIMIT`); see [HOSTINGER.md](HOSTINGER.md) cron. |

**Live status (verified without SSH):** `desk`/`api` A → `189.72.187.23`; `cdn` CNAME → Bunny; health/feed/locations/nearest OK. After code pull: `bash /var/www/infacts/deploy/recover-desk.sh` (includes `prisma db push`) or step 1. Agent SSH as `root@189.72.187.23` was denied (no key).

Optional soon: Redis, Cloudflare, FCM Admin SDK JSON, `SARVAM_API_KEY` (see “Should have soon” above).
