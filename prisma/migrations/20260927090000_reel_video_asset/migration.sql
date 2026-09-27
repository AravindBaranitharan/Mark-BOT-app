-- AlterTable
ALTER TABLE "reels" ADD COLUMN "videoAssetId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "reels_videoAssetId_key" ON "reels"("videoAssetId");

-- AddForeignKey
ALTER TABLE "reels" ADD CONSTRAINT "reels_videoAssetId_fkey" FOREIGN KEY ("videoAssetId") REFERENCES "assets"("id") ON DELETE SET NULL ON UPDATE CASCADE;
