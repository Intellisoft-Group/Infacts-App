# Infacts V-1.0

60-word short-news platform with a 3D flip Reader app, paid-by-views Reporter app, and Next.js Admin + API.

| Surface | Stack |
|---------|--------|
| Reader | Flutter (`apps/reader`) |
| Reporter | Flutter (`apps/reporter`) |
| Admin + share pages + REST API | Next.js (`apps/web`) |
| Shared Flutter UI / flip / API client | `packages/flutter_core` |
| Database | PostgreSQL |
| Cache / jobs | Redis (optional locally; recommended on VPS) |

Design source of truth: [`design/`](design/).

## Quick start (local)

### 1. Database

Docker (preferred when Docker Desktop is available):

```bash
docker compose up -d
```

Or embedded Postgres (no Docker):

```bash
cd apps/web
npm run pg:start
```

Uses port **54329**, user/password/db `infacts` / `infacts_dev` / `infacts`.

If seed fails on encoding, recreate as UTF-8:

```bash
npx tsx scripts/recreate-db-utf8.ts
```

### 2. API + Admin

```bash
cd apps/web
cp .env.example .env   # or use the committed local .env template values
npm install
npx prisma generate
npx prisma db push
npm run db:seed
npm run dev
```

`db:seed` loads staff + a small AP demo place tree only. For the full India places catalog (states → districts → mandals → towns/villages → PINs), run once:

```bash
npm run db:import-places-all -- --fresh
```

See [`apps/web/data/README-locations.md`](apps/web/data/README-locations.md) and [`deploy/LAUNCH.md`](deploy/LAUNCH.md) step 2. Do not treat seed as national coverage.

- Admin: http://localhost:3000/login  
- Seeded staff: `admin@infacts.in` / `Infacts@Admin1`  
- Dev OTP: `123456`  
- Health: http://localhost:3000/api/v1/health  
- Share story: http://localhost:3000/s/{id}

### 3. Flutter apps

```bash
cd packages/flutter_core && flutter pub get
cd ../../apps/reader && flutter pub get && flutter run
cd ../reporter && flutter pub get && flutter run
```

API base URL defaults to `http://10.0.2.2:3000` on Android emulator and `http://localhost:3000` elsewhere. Override with:

```bash
flutter run --dart-define=NEXT_PUBLIC_API_URL=https://api.infacts.net
```

## Domains (`infacts.net`)

| Host | Use |
|------|-----|
| `desk.infacts.net` | Staff desk / admin (`NEXT_PUBLIC_APP_URL`) |
| `api.infacts.net` | Flutter apps (`NEXT_PUBLIC_API_URL`) |
| `cdn.infacts.net` | Bunny media (`BUNNY_CDN_URL`) |
| `www.infacts.net` | Marketing |

Full map: [`deploy/DOMAINS.md`](deploy/DOMAINS.md)

## Launch / Hostinger VPS deploy

**Must-have vs can-wait:** [`deploy/LAUNCH.md`](deploy/LAUNCH.md)  
**Step-by-step VPS:** [`deploy/HOSTINGER.md`](deploy/HOSTINGER.md)

1. Provision a KVM VPS (Ubuntu 22.04+). Install Node 20+, Nginx, PostgreSQL 16, Redis (recommended), Certbot, PM2.
2. Clone repo to `/var/www/infacts`. DNS: `desk` + `api` A → VPS IP.
3. Create DB/user **`infacts`**, set `apps/web/.env` from `.env.production.example` (strong secrets, `NEXT_PUBLIC_APP_URL=https://desk.infacts.net`, Bunny `cdn.infacts.net`, `MEDIA_ROOT=/var/www/infacts/media`). Soft launch: `AUTH_OTP_ENABLED=false`. Deploy only under `/var/www/infacts` so other VPS projects can use `/var/www/<other>` + ports 3001+.
4. `mkdir -p /var/www/infacts/media && chown -R www-data:www-data /var/www/infacts/media`
5. In `apps/web`: `rm -rf .next && npm ci && npx prisma db push && npm run db:seed && npm run build`
6. Full India places (once, long-running in `tmux`): `npm run db:import-places-all -- --fresh` — required for GPS nearest / national place search; `db:seed` alone is not enough ([LAUNCH.md](deploy/LAUNCH.md) step 2).
7. Copy [`deploy/nginx/infacts.conf`](deploy/nginx/infacts.conf) (`desk` + `api`), enable site, Certbot both names.
8. `pm2 start deploy/pm2/ecosystem.config.cjs && pm2 save`
9. Preflight: `cd apps/web && npm run check:launch`
10. Cron publish-due (see HOSTINGER.md). Flutter/Android Studio: apps default to `https://api.infacts.net`.
11. Staff bookmark: **https://desk.infacts.net**

### Scale later

- Move PostgreSQL / Redis / media to dedicated hosts or managed services.
- Raise PM2 `instances` or put multiple Next.js nodes behind Nginx.
- Put `/media/` behind a CDN.
- Run BullMQ workers as a separate PM2 process when job volume grows.

## Pay & ads rules (from design tokens)

- Ads: 1 after every 4 news cards (admin 2–12)
- Pay: ₹10 / 1,000 verified views; 3+ seconds on card; once per reader; within 30 days of publish; Monday payouts; min ₹100

## Monorepo layout

```
design/                 Design handoff (screens, tokens, source)
apps/web/               Next.js Admin + /api/v1 + share pages
apps/reader/            Flutter Reader
apps/reporter/          Flutter Reporter
packages/flutter_core/  Theme, flip feed, API client
deploy/                 Nginx + PM2
docker-compose.yml      Postgres + Redis
```
