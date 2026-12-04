# Infacts hostname map (`infacts.net`)

| Hostname | Audience | Role |
|----------|----------|------|
| **`desk.infacts.net`** | Staff / editors | Desk console (`/desk`); guest `/` landing; **not** public share |
| **`api.infacts.net`** | Reader & Reporter apps | REST `/api/v1` (same Next.js app as desk) |
| **`read.infacts.net`** | Public / WhatsApp shares | Short news card pages `/s/{id}` + Get the app |
| **`cdn.infacts.net`** | Everyone | Bunny Pull Zone (story images) |
| **`www.infacts.net`** | Public | Marketing / download landing |
| **`infacts.net`** | Public | Redirect to `www` |

`desk`, `api`, and `read` point at the **same** VPS / PM2 process. See [nginx/infacts.conf](nginx/infacts.conf). Desk `/s/*` redirects to `read.infacts.net`.

### Staff sign-in (bookmark this)

`https://desk.infacts.net/workspace/enter`

Do **not** use `/login` — that path returns 404 on purpose. The desk root (`/`) shows a public Infacts landing for guests; signed-in staff are sent to `/desk`. Legacy `/admin` URLs redirect to `/desk`.

### Public share link (Reader)

`https://read.infacts.net/s/{storyId}`

Never share `desk.infacts.net` links with readers.

## Env

```env
NEXT_PUBLIC_APP_URL="https://desk.infacts.net"
NEXT_PUBLIC_SHARE_URL="https://read.infacts.net"
BUNNY_CDN_URL="https://cdn.infacts.net"
```

## Flutter / Android Studio

Default API host in code: **`https://api.infacts.net`**. Share host: **`https://read.infacts.net`**. Desk: **`https://desk.infacts.net`**.

```bash
# Optional (defaults already live):
flutter build apk --dart-define=NEXT_PUBLIC_API_URL=https://api.infacts.net
# Local Next.js on host (emulator):
flutter run --dart-define=NEXT_PUBLIC_API_URL=http://10.0.2.2:3000
```

## DNS checklist

1. A record `desk` → VPS IP  
2. A record `api` → same VPS IP  
3. A record `read` → same VPS IP  
4. CNAME `cdn` → Bunny `….b-cdn.net` (add custom hostname in Pull Zone)  
5. Certbot: `desk.infacts.net` + `api.infacts.net` + `read.infacts.net`  
6. Optional: `www` + apex redirect  

After DNS + Bunny hostname are live, finish media env vars on the VPS and run places import — see **Remaining ops** in [LAUNCH.md](LAUNCH.md).
