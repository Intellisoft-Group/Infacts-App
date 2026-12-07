import { existsSync } from "fs";
import path from "path";
import { prisma } from "@/lib/prisma";
import { requirePage } from "@/lib/admin-guard";
import { Badge, PageHeader } from "@/components/admin/ui";
import ApiKeysManager from "@/components/admin/ApiKeysManager";
import { isBunnyMediaEnabled } from "@/lib/media-storage";
import { isOtpEnabled } from "@/lib/auth";
import { fcmConfigured } from "@/lib/notify";

export const metadata = { title: "Integrations" };
export const dynamic = "force-dynamic";

export default async function IntegrationsPage() {
  const { canEdit } = await requirePage("settings");
  const keys = await prisma.apiKey.findMany({ orderBy: { createdAt: "desc" } });
  const env = (k: string) => !!process.env[k];
  const bunny = isBunnyMediaEnabled();
  const rows = [
    { name: "PostgreSQL", detail: "DATABASE_URL", ok: env("DATABASE_URL") },
    { name: "Redis (queues)", detail: "REDIS_URL", ok: env("REDIS_URL") },
    {
      name: "Sarvam AI (summarize only)",
      detail: env("SARVAM_API_KEY")
        ? "SARVAM_API_KEY — sarvam-105b punchy summaries for ingest (not translation)"
        : "Not set — auto-ingest will skip cards until configured",
      ok: env("SARVAM_API_KEY"),
    },
    {
      name: "Firebase Cloud Messaging",
      detail: "secrets/firebase-adminsdk.json (project_id=infacts-app) or FCM_SERVER_KEY",
      ok:
        fcmConfigured() ||
        existsSync(path.join(process.cwd(), "secrets", "firebase-adminsdk.json")) ||
        existsSync(path.join(process.cwd(), "secrets", "firebase-adminsdk.json.json")),
    },
    {
      name: "Reader phone sign-in",
      detail: "Live — number only via /auth/phone (OTP/SMS not required yet)",
      ok: true,
    },
    {
      name: "Phone OTP (SMS)",
      detail: isOtpEnabled()
        ? env("MSG91_AUTH_KEY")
          ? "Enabled — MSG91"
          : env("SMS_API_KEY")
            ? "Enabled — SMS_API_KEY"
            : process.env.OTP_DEV_MODE === "true"
              ? "Enabled — OTP_DEV_MODE"
              : "Enabled — configure MSG91"
        : "Off — AUTH_OTP_ENABLED=false (optional later step)",
      ok:
        isOtpEnabled() &&
        (env("MSG91_AUTH_KEY") ||
          env("SMS_API_KEY") ||
          (process.env.OTP_DEV_MODE === "true" && process.env.NODE_ENV !== "production")),
    },
    { name: "UPI payout gateway", detail: "PAYOUT_API_KEY", ok: env("PAYOUT_API_KEY") },
    {
      name: "Bunny Storage + CDN",
      detail: bunny
        ? "BUNNY_* set — use Pull Zone Standard for India performance"
        : "Not set — using local MEDIA_ROOT",
      ok: bunny,
    },
    {
      name: "Local media fallback",
      detail: process.env.MEDIA_ROOT ?? "./media/uploads",
      ok: true,
    },
    {
      name: "Automation jobs",
      detail: "jobs:ingest-feeds + jobs:process-auto-content",
      ok: true,
    },
  ];
  return (
    <>
      <PageHeader title="Integrations & API" />
      <div className="stack">
        <div className="card">
          <div className="card-head">
            <h2>Services &amp; webhooks</h2>
            <span className="aside">Read from server configuration</span>
          </div>
          <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Service</th>
                <th>Configured by</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.name}>
                  <td>
                    <span className="cell-title">{r.name}</span>
                  </td>
                  <td className="muted">{r.detail}</td>
                  <td>
                    <Badge tone={r.ok ? "success" : "warning"}>{r.ok ? "Healthy" : "Not configured"}</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </div>
        <ApiKeysManager
          canEdit={canEdit}
          keys={keys.map((k) => ({
            id: k.id,
            name: k.name,
            prefix: k.prefix,
            active: k.active,
            lastUsedAt: k.lastUsedAt?.toISOString() ?? null,
            createdAt: k.createdAt.toISOString(),
          }))}
        />
      </div>
    </>
  );
}
