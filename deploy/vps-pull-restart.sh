#!/usr/bin/env bash
# Run on the VPS after git push to main.
set -euo pipefail
cd /var/www/infacts
git pull origin main
cd apps/web
npm ci
npm run build

# Web + continuous feed pipeline
pm2 startOrReload /var/www/infacts/deploy/pm2/ecosystem.config.cjs --update-env
pm2 save

# Publish-due cron stays as safety net only.
# Ingest + process-auto are owned by PM2 infacts-pipeline — strip old cron lines.
CRON_PUB='* * * * * cd /var/www/infacts/apps/web && npm run jobs:publish-due >> /var/log/infacts-publish.log 2>&1'
CRON_PROC='*/2 * * * * cd /var/www/infacts/apps/web && npm run jobs:process-auto-content >> /var/log/infacts-auto.log 2>&1'
CRON_ING='7-59/15 * * * * cd /var/www/infacts/apps/web && npm run jobs:ingest-feeds >> /var/log/infacts-ingest.log 2>&1'
TMP=$(mktemp)
crontab -l 2>/dev/null >"$TMP" || true
# Drop legacy ingest/process crons (pipeline worker replaces them)
grep -vxF "$CRON_PROC" "$TMP" >"${TMP}.2" || true
mv "${TMP}.2" "$TMP"
grep -vxF "$CRON_ING" "$TMP" >"${TMP}.2" || true
mv "${TMP}.2" "$TMP"
grep -Fqx "$CRON_PUB" "$TMP" || echo "$CRON_PUB" >>"$TMP"
crontab "$TMP"
rm -f "$TMP"

# Prefer canonical FCM filename if only the double-.json copy exists
if [[ ! -f secrets/firebase-adminsdk.json && -f secrets/firebase-adminsdk.json.json ]]; then
  cp -f secrets/firebase-adminsdk.json.json secrets/firebase-adminsdk.json
fi

# OTP auto-on: clear AUTH_OTP_ENABLED=false so MSG91/SMS keys enable OTP
if grep -qE '^AUTH_OTP_ENABLED="?false"?' .env 2>/dev/null; then
  if grep -qE '^(MSG91_AUTH_KEY|SMS_API_KEY)="?[^"]+' .env; then
    sed -i 's/^AUTH_OTP_ENABLED=.*/AUTH_OTP_ENABLED=""/' .env
    echo "OTP: switched to auto (SMS keys present)"
  fi
fi

# Ensure CRON_SECRET exists for HTTP cron backup.
# CLI jobs (crontab npm run jobs:*) require the same value as CRON_JOB_TOKEN —
# otherwise assertCronAllowed throws "CRON_SECRET mismatch" and publish stops.
if ! grep -qE '^CRON_SECRET=.+' .env 2>/dev/null; then
  SECRET=$(openssl rand -hex 24)
  echo "CRON_SECRET=\"$SECRET\"" >> .env
  echo "CRON_SECRET generated — use for HTTP cron Authorization Bearer"
fi
# Mirror secret → token so crontab CLI jobs + pipeline worker are allowed.
CRON_VAL=$(grep -E '^CRON_SECRET=' .env | head -1 | sed 's/^CRON_SECRET=//' | tr -d '"' | tr -d "'")
if [[ -n "${CRON_VAL}" ]]; then
  if grep -qE '^CRON_JOB_TOKEN=' .env 2>/dev/null; then
    sed -i "s|^CRON_JOB_TOKEN=.*|CRON_JOB_TOKEN=\"${CRON_VAL}\"|" .env
  else
    echo "CRON_JOB_TOKEN=\"${CRON_VAL}\"" >> .env
  fi
  echo "CRON_JOB_TOKEN synced to CRON_SECRET (CLI cron + pipeline unblocked)"
fi

npm run check:launch || true
echo DEPLOY_OK
echo "Pipeline: pm2 logs infacts-pipeline --lines 50"
echo "HTTP publish backup: curl -fsS -H \"Authorization: Bearer \$CRON_SECRET\" https://api.infacts.net/api/v1/cron/publish-due"
