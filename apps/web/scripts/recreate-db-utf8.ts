/**
 * Embedded Postgres on Windows may create databases as WIN1252, which breaks Telugu/Hindi text.
 * Run once:  npx tsx scripts/recreate-db-utf8.ts   (drops & recreates `infacts` as UTF8, then run db:push + db:seed)
 */
import { PrismaClient } from "@prisma/client";

async function main() {
  const url = (process.env.DATABASE_URL || "").replace(/\/infacts(\?|$)/, "/postgres$1");
  const admin = new PrismaClient({ datasourceUrl: url });
  const enc = await admin.$queryRawUnsafe<{ pg_encoding_to_char: string }[]>(
    "SELECT pg_encoding_to_char(encoding) FROM pg_database WHERE datname='infacts'"
  );
  if (enc[0]?.pg_encoding_to_char === "UTF8") {
    console.log("infacts is already UTF8");
    return admin.$disconnect();
  }
  await admin.$executeRawUnsafe(
    "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname='infacts' AND pid <> pg_backend_pid()"
  );
  await admin.$executeRawUnsafe("DROP DATABASE IF EXISTS infacts");
  await admin.$executeRawUnsafe("CREATE DATABASE infacts ENCODING 'UTF8' TEMPLATE template0 LC_COLLATE 'C' LC_CTYPE 'C'");
  console.log("Recreated infacts as UTF8");
  await admin.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
