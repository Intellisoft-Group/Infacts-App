-- Rename LocationLevel.TOWN → LOCALITY (idempotent if already LOCALITY).
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_enum e
    JOIN pg_type t ON t.oid = e.enumtypid
    WHERE t.typname = 'LocationLevel' AND e.enumlabel = 'TOWN'
  ) THEN
    ALTER TYPE "LocationLevel" RENAME VALUE 'TOWN' TO 'LOCALITY';
  END IF;
END $$;
