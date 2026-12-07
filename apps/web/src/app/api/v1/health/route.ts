import { prisma } from "@/lib/prisma";
import { json } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function GET() {
  let db = "down";
  try {
    await prisma.$queryRaw`SELECT 1`;
    db = "up";
  } catch {
    db = "down";
  }
  return json({ ok: db === "up", service: "infacts-api", version: "1.0.0", db, time: new Date().toISOString() }, db === "up" ? 200 : 503);
}
