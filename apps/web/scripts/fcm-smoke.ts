/**
 * Prove FCM works on this host (Admin SDK + registered tokens).
 * Includes guest Reader tokens (story digests do too; Desk broadcast does not).
 *
 *   cd apps/web && npx tsx scripts/fcm-smoke.ts
 */
import { existsSync, readFileSync } from "fs";
import { resolve } from "path";
import { PrismaClient } from "@prisma/client";
import { loadEnvFile } from "../src/lib/load-env";
import { fcmConfigured, sendFcmToTokens } from "../src/lib/notify";

loadEnvFile();

const prisma = new PrismaClient();

async function main() {
  const saPath =
    (process.env.FCM_SERVICE_ACCOUNT_PATH || "").trim() ||
    (process.env.GOOGLE_APPLICATION_CREDENTIALS || "").trim() ||
    resolve(process.cwd(), "secrets", "firebase-adminsdk.json");
  const saAlt = resolve(process.cwd(), "secrets", "firebase-adminsdk.json.json");

  console.log(`[fcm-smoke] cwd=${process.cwd()}`);
  console.log(`[fcm-smoke] serviceAccountPath=${saPath}`);
  console.log(`[fcm-smoke] fileExists=${existsSync(saPath) || existsSync(saAlt)}`);
  console.log(`[fcm-smoke] fcmConfigured=${fcmConfigured()}`);

  const pathToRead = existsSync(saPath) ? saPath : existsSync(saAlt) ? saAlt : null;
  if (pathToRead) {
    try {
      const raw = JSON.parse(readFileSync(pathToRead, "utf8")) as { project_id?: string };
      console.log(`[fcm-smoke] project_id=${raw.project_id || "?"} path=${pathToRead}`);
      if (raw.project_id && raw.project_id !== "infacts-app") {
        console.error(
          `[fcm-smoke] FAIL — project_id=${raw.project_id} must be infacts-app (Reader google-services.json)`,
        );
        process.exit(1);
      }
    } catch (e) {
      console.error("[fcm-smoke] failed to parse service account JSON", e);
    }
  }

  const rows = await prisma.fcmToken.findMany({
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      token: true,
      platform: true,
      activeOnFeedAt: true,
      user: { select: { id: true, guest: true, kind: true, language: true } },
    },
  });
  console.log(`[fcm-smoke] tokens=${rows.length}`);
  for (const r of rows.slice(0, 10)) {
    console.log(
      `[fcm-smoke] token platform=${r.platform} guest=${r.user?.guest} kind=${r.user?.kind} lang=${r.user?.language} activeOnFeedAt=${r.activeOnFeedAt?.toISOString() ?? "null"}`,
    );
  }

  if (!fcmConfigured()) {
    console.error(
      "[fcm-smoke] FAIL — put Firebase Admin SDK JSON at secrets/firebase-adminsdk.json (project_id must match Reader google-services.json).",
    );
    process.exit(1);
  }
  if (rows.length === 0) {
    console.error(
      "[fcm-smoke] FAIL — no FcmToken rows. Install Reader APK, open app, allow notifications.",
    );
    process.exit(1);
  }

  // Clear presence so this smoke is not confused with story appForegroundSkipped.
  await prisma.fcmToken.updateMany({ data: { activeOnFeedAt: null } });
  console.log("[fcm-smoke] cleared activeOnFeedAt on all tokens — lock/background the phone now");

  const title = `Infacts FCM smoke ${new Date().toISOString().slice(11, 19)}`;
  const tokens = [...new Set(rows.map((r) => r.token).filter(Boolean))];
  const result = await sendFcmToTokens(tokens, {
    title,
    // Title-only tray (matches product); body omitted.
    data: { smoke: "1" },
  });
  console.log(
    `[fcm-smoke] attempted=${result.attempted} success=${result.success} skipped=${result.skipped} pruned=${result.pruned}`,
  );
  if (result.skipped || result.success < 1) {
    console.error(
      `[fcm-smoke] FAIL — no successful FCM delivery (attempted=${result.attempted}). Check Admin SDK + tokens.`,
    );
    process.exit(1);
  }
  console.log(`[fcm-smoke] OK — delivered test "${title}" to ${result.success} device(s). Check the phone tray.`);
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
