/**
 * Production launch preflight — run on the VPS after filling .env:
 *   npm run check:launch
 *
 * Exit 0 = must-haves OK (warnings may still print).
 * Exit 1 = missing launch blockers.
 */
import fs from "fs";
import path from "path";
import { PrismaClient } from "@prisma/client";

/** Load KEY=VALUE from .env into process.env (does not override existing). */
function loadDotEnv() {
  const candidates = [
    path.join(process.cwd(), ".env"),
    path.join(process.cwd(), ".env.local"),
    path.join(__dirname, "..", ".env"),
    path.join(__dirname, "..", ".env.local"),
  ];
  for (const file of candidates) {
    if (!fs.existsSync(file)) continue;
    const text = fs.readFileSync(file, "utf8");
    for (const line of text.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq <= 0) continue;
      const key = trimmed.slice(0, eq).trim();
      let val = trimmed.slice(eq + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (key && process.env[key] === undefined) process.env[key] = val;
    }
    break;
  }
}

loadDotEnv();

type Check = { ok: boolean; must: boolean; label: string; detail?: string };

function env(name: string) {
  const v = process.env[name]?.trim();
  return v || "";
}

function isWeak(secret: string) {
  if (!secret) return true;
  const weak = ["change-me", "dev-secret", "dev-captcha", "CHANGE_ME", "changeme"];
  return weak.some((w) => secret.toLowerCase().includes(w.toLowerCase())) || secret.length < 16;
}

function looksHttpsPublic(url: string) {
  if (!url) return false;
  try {
    const u = new URL(url);
    if (u.protocol !== "https:") return false;
    if (u.hostname === "localhost" || u.hostname === "127.0.0.1") return false;
    return true;
  } catch {
    return false;
  }
}

async function main() {
  const checks: Check[] = [];

  const databaseUrl = env("DATABASE_URL");
  checks.push({
    must: true,
    ok: !!databaseUrl,
    label: "DATABASE_URL",
    detail: databaseUrl ? "set" : "missing",
  });

  for (const key of ["JWT_SECRET", "JWT_REFRESH_SECRET", "CAPTCHA_SECRET"] as const) {
    const v = env(key) || (key === "CAPTCHA_SECRET" ? env("JWT_SECRET") : "");
    checks.push({
      must: true,
      ok: !isWeak(v),
      label: key,
      detail: !v ? "missing" : isWeak(v) ? "too weak / placeholder — use a long random string" : "ok",
    });
  }

  const appUrl = env("NEXT_PUBLIC_APP_URL");
  let appUrlLocal = false;
  try {
    const u = appUrl ? new URL(appUrl) : null;
    appUrlLocal = !!u && (u.hostname === "localhost" || u.hostname === "127.0.0.1");
  } catch {
    appUrlLocal = false;
  }
  checks.push({
    // Localhost is OK for laptop/dev; VPS must use public https desk URL.
    must: !appUrlLocal,
    ok: looksHttpsPublic(appUrl) || appUrlLocal,
    label: "NEXT_PUBLIC_APP_URL (desk)",
    detail: !appUrl
      ? "missing — use https://desk.infacts.net"
      : looksHttpsPublic(appUrl)
        ? `${appUrl} (Flutter apps should use https://api.infacts.net)`
        : appUrlLocal
          ? `${appUrl} — OK for local; set https://desk.infacts.net on VPS`
          : "must be public https://… e.g. https://desk.infacts.net",
  });

  const bunny =
    !!env("BUNNY_STORAGE_ZONE") && !!env("BUNNY_STORAGE_API_KEY") && !!env("BUNNY_CDN_URL");
  const mediaRoot = env("MEDIA_ROOT") || "./media/uploads";
  const mediaAbs = path.resolve(process.cwd(), mediaRoot);
  let mediaWritable = false;
  try {
    fs.mkdirSync(mediaAbs, { recursive: true });
    fs.accessSync(mediaAbs, fs.constants.W_OK);
    mediaWritable = true;
  } catch {
    mediaWritable = false;
  }
  checks.push({
    must: true,
    ok: bunny || mediaWritable,
    label: "Media (Bunny or MEDIA_ROOT)",
    detail: bunny
      ? `Bunny CDN ${env("BUNNY_CDN_URL")}`
      : mediaWritable
        ? `local writable ${mediaAbs}`
        : "configure Bunny keys or a writable MEDIA_ROOT",
  });

  checks.push({
    must: false,
    ok: bunny,
    label: "Bunny Storage + CDN",
    detail: bunny ? "configured" : "optional for day-1 — add when uploading real media",
  });

  checks.push({
    must: false,
    ok: !!env("REDIS_URL"),
    label: "REDIS_URL",
    detail: env("REDIS_URL")
      ? "set — login rate-limit + queues"
      : "optional — login throttle falls back to in-memory per process",
  });

  const adminPw = env("DEFAULT_ADMIN_PASSWORD");
  checks.push({
    must: false,
    ok: !!adminPw && adminPw.length >= 12 && !/infacts@admin1/i.test(adminPw) && !/change-me/i.test(adminPw),
    label: "DEFAULT_ADMIN_PASSWORD",
    detail: !adminPw
      ? "unset — seed will refuse weak password in production NODE_ENV"
      : adminPw.length < 12 || /infacts@admin1/i.test(adminPw) || /change-me/i.test(adminPw)
        ? "too weak / placeholder — change before shared deploy"
        : "ok",
  });

  const otpDev = env("OTP_DEV_MODE") === "true";
  const nodeProduction = env("NODE_ENV") === "production";
  checks.push({
    // Must-fail when production deploy still has OTP_DEV_MODE on.
    must: nodeProduction,
    ok: !otpDev,
    label: "OTP_DEV_MODE",
    detail: otpDev
      ? nodeProduction
        ? "true under NODE_ENV=production — disable before public traffic"
        : "true — local/dev only; runtime ignores this when NODE_ENV=production"
      : "false (production-safe OTP)",
  });

  const fcmPath =
    env("FCM_SERVICE_ACCOUNT_PATH") || env("GOOGLE_APPLICATION_CREDENTIALS") || "";
  const fcmFileOk = fs.existsSync(
    fcmPath || path.join(process.cwd(), "secrets", "firebase-adminsdk.json")
  );
  const fcmOk = fcmFileOk || !!env("FCM_SERVER_KEY");
  checks.push({
    must: false,
    ok: fcmOk,
    label: "FCM (Admin SDK JSON)",
    detail: fcmOk
      ? "set — OS push enabled"
      : "missing secrets/firebase-adminsdk.json — admin push stays in-app only",
  });

  checks.push({
    must: false,
    ok: !!env("SARVAM_API_KEY"),
    label: "SARVAM_API_KEY",
    detail: env("SARVAM_API_KEY")
      ? "set — sarvam-105b ingest cards (no heuristic)"
      : "missing — auto-ingest cards will SKIP until set",
  });

  const shareUrl = env("NEXT_PUBLIC_SHARE_URL") || env("SHARE_URL");
  checks.push({
    must: false,
    ok: looksHttpsPublic(shareUrl) || shareUrl === "",
    label: "NEXT_PUBLIC_SHARE_URL (read)",
    detail: !shareUrl
      ? "unset — code defaults to https://read.infacts.net"
      : looksHttpsPublic(shareUrl)
        ? shareUrl
        : "should be public https://read.infacts.net",
  });

  // Weak default JWT in code path is blocked above; flag NODE_ENV mismatch.
  const nodeEnv = env("NODE_ENV") || "(unset)";
  checks.push({
    must: false,
    ok: nodeEnv !== "development" || !looksHttpsPublic(appUrl),
    label: "NODE_ENV",
    detail: `NODE_ENV=${nodeEnv}`,
  });

  checks.push({
    must: false,
    ok: !!env("MSG91_AUTH_KEY") || !!env("SMS_API_KEY"),
    label: "SMS / MSG91",
    detail: env("MSG91_AUTH_KEY") || env("SMS_API_KEY") ? "set" : "optional until real OTP",
  });

  // DB connectivity + seed places
  if (databaseUrl) {
    const prisma = new PrismaClient();
    try {
      await prisma.$queryRaw`SELECT 1`;
      checks.push({ must: true, ok: true, label: "Postgres connection", detail: "ok" });

      const towns = await prisma.location.count({
        where: { level: "LOCALITY", lat: { not: null }, lng: { not: null } },
      });
      checks.push({
        must: true,
        ok: towns > 0,
        label: "Seeded towns with lat/lng",
        detail: towns > 0 ? `${towns} town(s)` : "run npm run db:seed (or import places with coordinates)",
      });

      const staff = await prisma.staff.count({ where: { active: true } });
      checks.push({
        must: true,
        ok: staff > 0,
        label: "Active staff account",
        detail: staff > 0 ? `${staff} staff` : "run npm run db:seed",
      });
    } catch (e) {
      checks.push({
        must: true,
        ok: false,
        label: "Postgres connection",
        detail: (e as Error).message,
      });
    } finally {
      await prisma.$disconnect();
    }
  }

  console.log("\nInfacts launch preflight\n");
  let failedMust = 0;
  for (const c of checks) {
    const tag = c.ok ? "OK  " : c.must ? "FAIL" : "WARN";
    if (!c.ok && c.must) failedMust++;
    console.log(`[${tag}] ${c.label}${c.detail ? ` — ${c.detail}` : ""}`);
  }

  console.log(
    failedMust
      ? `\n${failedMust} must-have check(s) failed. Fix before public launch.\n`
      : `\nMust-haves look good. See deploy/LAUNCH.md for Flutter URL + cron.\n`
  );
  process.exit(failedMust ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
