#!/usr/bin/env bash
# Restore desk/api: app rebuild + HTTPS (login cookies require Secure/HTTPS).
# Run on VPS as root: bash /var/www/infacts/deploy/recover-desk.sh
set -euo pipefail

APP=/var/www/infacts
WEB="$APP/apps/web"
NGINX_SITE=/etc/nginx/sites-available/infacts
CERT_DIR=/etc/letsencrypt/live/desk.infacts.net

echo "==> Pull latest main"
cd "$APP"
git fetch origin
git reset --hard origin/main

echo "==> Clear Next/PM2/nginx caches"
cd "$WEB"
rm -rf .next node_modules/.cache
pm2 flush infacts-web 2>/dev/null || true
rm -rf /var/cache/nginx/* 2>/dev/null || true

echo "==> Install nginx site (HTTP→HTTPS + SSL proxy)"
cp "$APP/deploy/nginx/infacts.conf" "$NGINX_SITE"
ln -sf "$NGINX_SITE" /etc/nginx/sites-enabled/infacts

# Prefer existing cert name; fall back to api-named cert if that is what certbot used.
if [[ ! -f "$CERT_DIR/fullchain.pem" ]]; then
  if [[ -f /etc/letsencrypt/live/api.infacts.net/fullchain.pem ]]; then
    echo "==> Using cert name api.infacts.net"
    sed -i 's|/etc/letsencrypt/live/desk.infacts.net/|/etc/letsencrypt/live/api.infacts.net/|g' "$NGINX_SITE"
    CERT_DIR=/etc/letsencrypt/live/api.infacts.net
  fi
fi

if [[ ! -f "$CERT_DIR/fullchain.pem" ]]; then
  echo "==> No TLS cert found — issuing with certbot (needs ports 80/443 open)"
  # Temporarily allow HTTP ACME without redirect-only if cert missing:
  mkdir -p /var/www/html
  certbot certonly --webroot -w /var/www/html \
    -d desk.infacts.net -d api.infacts.net -d read.infacts.net \
    --non-interactive --agree-tos --register-unsafely-without-email || \
  certbot certonly --nginx \
    -d desk.infacts.net -d api.infacts.net -d read.infacts.net \
    --non-interactive --agree-tos --register-unsafely-without-email
fi

# Ensure ssl helper files exist (certbot usually installs these).
mkdir -p /etc/letsencrypt
if [[ ! -f /etc/letsencrypt/options-ssl-nginx.conf ]]; then
  cat >/etc/letsencrypt/options-ssl-nginx.conf <<'EOF'
ssl_session_cache shared:le_nginx_SSL:10m;
ssl_session_timeout 1440m;
ssl_session_tickets off;
ssl_protocols TLSv1.2 TLSv1.3;
ssl_prefer_server_ciphers off;
EOF
fi
if [[ ! -f /etc/letsencrypt/ssl-dhparams.pem ]]; then
  # Lightweight placeholder so nginx -t passes; replace with real dhparam when convenient.
  openssl dhparam -out /etc/letsencrypt/ssl-dhparams.pem 2048
fi

echo "==> Install + Prisma schema push + build"
cd "$WEB"
npm ci
npx prisma generate
# Must rename TOWN→LOCALITY before db push so GPS/nearest keep working
npm run db:fix-location-level || true
npx prisma db push
npm run build

echo "==> Restart PM2"
pm2 delete infacts-web 2>/dev/null || true
pm2 start "$APP/deploy/pm2/ecosystem.config.cjs"
pm2 save

echo "==> Reload nginx"
nginx -t
systemctl reload nginx

echo "==> Local checks"
curl -sS -o /dev/null -w "local-login %{http_code}\n" --max-time 10 http://127.0.0.1:3000/login || true
curl -sS --max-time 8 http://127.0.0.1:3000/api/v1/health || true
echo
curl -sS -o /dev/null -w "https-login %{http_code}\n" --max-time 15 https://desk.infacts.net/login || true
curl -sS -o /dev/null -w "https-api %{http_code}\n" --max-time 10 https://api.infacts.net/api/v1/health || true
ss -lntp | grep -E ':443|:80|:3000' || true
pm2 list
echo "Done. Use https://desk.infacts.net/login (HTTP alone cannot keep Secure login cookies)."
