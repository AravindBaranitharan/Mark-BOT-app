-- AlterTable
ALTER TABLE "clients" ADD COLUMN "monthlyVideoTarget" INTEGER NOT NULL DEFAULT 15;

-- AlterTable
ALTER TABLE "reels" ADD COLUMN "videoEditorId" TEXT;

-- AlterTable
ALTER TABLE "board_tasks" ADD COLUMN "autoKey" TEXT;

-- CreateIndex
CREATE INDEX "reels_videoEditorId_idx" ON "reels"("videoEditorId");

-- CreateIndex
CREATE UNIQUE INDEX "board_tasks_clientId_autoKey_key" ON "board_tasks"("clientId", "autoKey");

-- AddForeignKey
ALTER TABLE "reels" ADD CONSTRAINT "reels_videoEditorId_fkey" FOREIGN KEY ("videoEditorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
