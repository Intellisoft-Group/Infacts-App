/**
 * Prove FCM works on this host (Admin SDK + registered tokens).
 *
 *   cd apps/web && npx tsx scripts/fcm-smoke.ts
 */
import { existsSync, readFileSync } from "fs";
import { resolve } from "path";
import { PrismaClient } from "@prisma/client";
import { loadEnvFile } from "../src/lib/load-env";
import { broadcast, fcmConfigured } from "../src/lib/notify";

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

  const tokenCount = await prisma.fcmToken.count();
  const byPlatform = await prisma.fcmToken.groupBy({ by: ["platform"], _count: true });
  console.log(`[fcm-smoke] tokens=${tokenCount}`, byPlatform);

  if (!fcmConfigured()) {
    console.error(
      "[fcm-smoke] FAIL — put Firebase Admin SDK JSON at secrets/firebase-adminsdk.json (project_id must match Reader google-services.json).",
    );
    process.exit(1);
  }
  if (tokenCount === 0) {
    console.error(
      "[fcm-smoke] FAIL — no FcmToken rows. Install Reader APK, open app, allow notifications.",
    );
    process.exit(1);
  }

  const title = `Infacts FCM smoke ${new Date().toISOString().slice(11, 19)}`;
  const result = await broadcast({
    kind: "STORY",
    title,
    body: "If you see this, push delivery works.",
    data: { smoke: "1" },
    limit: Math.min(tokenCount, 50),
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
  console.log(`[fcm-smoke] OK — delivered test "${title}" to ${result.success} device(s). Check the phone.`);
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
