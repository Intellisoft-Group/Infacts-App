-- AlterTable
ALTER TABLE "Campaign" ADD COLUMN IF NOT EXISTS "creative" JSONB;

-- CreateTable
CREATE TABLE IF NOT EXISTS "AdLead" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdLead_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "AdLead_campaignId_createdAt_idx" ON "AdLead"("campaignId", "createdAt");

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "AdLead" ADD CONSTRAINT "AdLead_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
