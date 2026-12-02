/**
 * Rename LocationLevel enum value TOWN → LOCALITY (idempotent).
 * Run on any DB still returning level=TOWN from the API.
 *
 *   cd apps/web && npm run db:fix-location-level
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  await prisma.$executeRawUnsafe(`
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_enum e
    JOIN pg_type t ON t.oid = e.enumtypid
    WHERE t.typname = 'LocationLevel' AND e.enumlabel = 'TOWN'
  ) THEN
    ALTER TYPE "LocationLevel" RENAME VALUE 'TOWN' TO 'LOCALITY';
    RAISE NOTICE 'Renamed LocationLevel.TOWN → LOCALITY';
  ELSE
    RAISE NOTICE 'LocationLevel.TOWN already gone (LOCALITY in use)';
  END IF;
END $$;
`);

  const rows = await prisma.$queryRawUnsafe<{ enumlabel: string }[]>(
    `SELECT e.enumlabel
     FROM pg_enum e
     JOIN pg_type t ON t.oid = e.enumtypid
     WHERE t.typname = 'LocationLevel'
     ORDER BY e.enumsortorder`,
  );
  console.log(
    "[fix-location-level] enum values:",
    rows.map((r) => r.enumlabel).join(", "),
  );
  if (rows.some((r) => r.enumlabel === "TOWN")) {
    throw new Error("TOWN still present after rename");
  }
  if (!rows.some((r) => r.enumlabel === "LOCALITY")) {
    throw new Error("LOCALITY missing from LocationLevel");
  }
  console.log("[fix-location-level] OK");
}

main()
  .then(() => prisma.$disconnect())
  .then(() => process.exit(0))
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
