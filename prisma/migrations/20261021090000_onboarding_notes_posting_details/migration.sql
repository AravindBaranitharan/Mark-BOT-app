-- AlterTable
ALTER TABLE "client_posting_records" ADD COLUMN "platform" TEXT,
ADD COLUMN "scheduledTime" TEXT,
ADD COLUMN "caption" TEXT,
ADD COLUMN "hashtags" TEXT,
ADD COLUMN "thumbnailAssetId" TEXT;

-- CreateTable
CREATE TABLE "client_onboarding_notes" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "meetingDate" DATE NOT NULL,
    "notes" TEXT NOT NULL,
    "createdById" TEXT,
    "updatedById" TEXT,
    "organizationId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "client_onboarding_notes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "client_posting_records_thumbnailAssetId_key" ON "client_posting_records"("thumbnailAssetId");

-- CreateIndex
CREATE INDEX "client_onboarding_notes_clientId_meetingDate_idx" ON "client_onboarding_notes"("clientId", "meetingDate");

-- CreateIndex
CREATE INDEX "client_onboarding_notes_organizationId_idx" ON "client_onboarding_notes"("organizationId");

-- AddForeignKey
ALTER TABLE "client_posting_records" ADD CONSTRAINT "client_posting_records_thumbnailAssetId_fkey" FOREIGN KEY ("thumbnailAssetId") REFERENCES "assets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_onboarding_notes" ADD CONSTRAINT "client_onboarding_notes_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_onboarding_notes" ADD CONSTRAINT "client_onboarding_notes_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
