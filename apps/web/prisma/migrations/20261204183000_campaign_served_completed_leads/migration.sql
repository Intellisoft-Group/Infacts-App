-- Campaign delivery metrics: served (feed insert) vs impressions (client view),
-- plus video completedViews and lead conversions.
ALTER TABLE "Campaign" ADD COLUMN IF NOT EXISTS "served" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Campaign" ADD COLUMN IF NOT EXISTS "completedViews" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Campaign" ADD COLUMN IF NOT EXISTS "leadsCount" INTEGER NOT NULL DEFAULT 0;
