# Hostinger VPS — Infacts only (multi-project ready)

Lean list: [LAUNCH.md](LAUNCH.md). Hostnames: [DOMAINS.md](DOMAINS.md).

This repo deploys **only Infacts** (Desk + API). The same VPS can host more apps later under other directories/ports without colliding.

## Multi-project layout on one VPS

```text
/var/www/
  infacts/              ← this git clone (Infacts-App)
  <other-project>/      ← future apps
/etc/nginx/sites-available/
  infacts               ← only desk.infacts.net + api.infacts.net
  <other-project>       ← their server_name + proxy port
```

| Resource | Infacts | Future app |
|----------|---------|------------|
| Code | `/var/www/infacts` | `/var/www/<name>` |
| Node port | **3000** | **3001+** |
| PM2 name | `infacts-web` | e.g. `other-web` |
| Postgres | DB/user `infacts` | separate DB/user |
| Media | `/var/www/infacts/media` (+ Bunny CDN) | own folder / CDN |
| Nginx | `sites-available/infacts` | own site file |
| Cron | paths under `/var/www/infacts/apps/web` | own crons |

Shared OS services (OK to share): Nginx, Certbot, Node, PostgreSQL **server**, Redis **server**.  
Do **not** share: Infacts DB name, PM2 app name, port 3000, or Infacts nginx `server_name`.

## Sizing — Hostinger KVM 4

**Recommended:** **KVM 4** (4 vCPU · 16 GB RAM · 200 GB NVMe). Fine for Infacts + a small second app; watch RAM if you add heavy services.

## Stack

- Ubuntu 22.04+
- Node.js 20 LTS
- PostgreSQL 16
- Redis 7 (recommended; optional day 1)
- Nginx + Certbot
- PM2

## DNS (before SSL)

| Record | Name | Value |
|--------|------|--------|
| A | `desk` | VPS IP |
| A | `api` | Same VPS IP |
| CNAME | `cdn` | Bunny `….b-cdn.net` |

Grey-cloud (DNS only) until Certbot succeeds; then optional orange proxy for desk/api. Keep `cdn` DNS-only.

## Steps (Infacts only)

1. **Postgres (dedicated DB):**
   ```sql
   CREATE USER infacts WITH PASSWORD '…';
   CREATE DATABASE infacts OWNER infacts ENCODING 'UTF8';
   ```
2. **Clone only this repo:**
   ```bash
   mkdir -p /var/www
   git clone https://github.com/Intellisoft-Group/Infacts-App.git /var/www/infacts
   ```
3. **Env:**
   ```bash
   cd /var/www/infacts/apps/web
   cp .env.production.example .env
   # fill secrets; keep MEDIA_ROOT under this project:
   # MEDIA_ROOT=/var/www/infacts/media
   ```
4. **Media dir:**
   ```bash
   mkdir -p /var/www/infacts/media
   chown -R www-data:www-data /var/www/infacts/media
   ```
5. **Build:**
   ```bash
   cd /var/www/infacts/apps/web
   rm -rf .next && npm ci && npx prisma db push && npm run db:seed && npm run build
   ```
6. **Nginx (Infacts site only — not default_server for the whole box):**
   ```bash
   cp /var/www/infacts/deploy/nginx/infacts.conf /etc/nginx/sites-available/infacts
   ln -sf /etc/nginx/sites-available/infacts /etc/nginx/sites-enabled/infacts
   # leave other projects' sites alone; remove default only if unused
   nginx -t && systemctl reload nginx
   certbot --nginx -d desk.infacts.net -d api.infacts.net
   ```
7. **PM2 (named process):**
   ```bash
   pm2 start /var/www/infacts/deploy/pm2/ecosystem.config.cjs
   pm2 save && pm2 startup
   ```
8. **Preflight:** `cd /var/www/infacts/apps/web && npm run check:launch`
9. **Cron (Infacts paths only) — continuous drip:**
   ```cron
   # Go-live + push (~5 per language / min; PUBLISH_DUE_LIMIT × 5 langs)
   * * * * * cd /var/www/infacts/apps/web && npm run jobs:publish-due >> /var/log/infacts-publish.log 2>&1
   # Prepare PENDING → SCHEDULED now (60/run, every 2 min)
   */2 * * * * cd /var/www/infacts/apps/web && npm run jobs:process-auto-content >> /var/log/infacts-auto.log 2>&1
   # Fetch feeds (offset so it doesn't sync with process); age-gated + first-poll caps
   7-59/15 * * * * cd /var/www/infacts/apps/web && npm run jobs:ingest-feeds >> /var/log/infacts-ingest.log 2>&1
   ```

   **HTTP cron backup** (if CLI cron is flaky; set `CRON_SECRET` in `.env`):
   ```cron
   * * * * * curl -fsS -H "Authorization: Bearer $CRON_SECRET" "https://api.infacts.net/api/v1/cron/publish-due" >/dev/null
   */2 * * * * curl -fsS -H "Authorization: Bearer $CRON_SECRET" "https://api.infacts.net/api/v1/cron/process-auto-content" >/dev/null
   7-59/15 * * * * curl -fsS -H "Authorization: Bearer $CRON_SECRET" "https://api.infacts.net/api/v1/cron/ingest-feeds" >/dev/null
   ```
   Prefer **one** of CLI or HTTP for each job (not both), unless you want redundant runs.

   Env knobs in `apps/web/.env` (rate = 5 **per language** / min):
   ```
   PUBLISH_DUE_LIMIT=5
   PROCESS_AUTO_LIMIT=60
   INGEST_MAX_AGE_HOURS=24
   INGEST_FIRST_POLL_CAP=20
   INGEST_CREATE_CAP=40
   ```
   New autos use `scheduledAt=now`; consistency = minute cron × `PUBLISH_DUE_LIMIT` **per language** (up to ~25/min).  
   Pull existing future backlog: `npm run jobs:reschedule-auto-drip -- --apply`.  
   Prove push: `npm run jobs:fcm-smoke` (needs `secrets/firebase-adminsdk.json` + Reader FcmToken rows).  
   Unstick false-sent: `npx tsx scripts/reset-false-sent-pushes.ts --apply` then `npm run jobs:publish-due`.
10. Staff: **https://desk.infacts.net** → `/desk` (legacy `/admin` redirects here)  
    Apps (built on PC): `https://api.infacts.net`

## Adding another project later

1. Clone to `/var/www/<name>`
2. Run it on **port 3001+**
3. New nginx `server_name` + upstream
4. New Postgres database/user
5. Separate PM2 ecosystem / process name

## Upgrade path

- Move Postgres/Redis off-box if many apps share the VPS
- Keep heroes on `cdn.infacts.net`
- Raise PM2 instances only for Infacts if needed
