-- AlterTable
ALTER TABLE "client_topics" ADD COLUMN "script" TEXT,
ADD COLUMN "scriptStatus" TEXT NOT NULL DEFAULT 'draft',
ADD COLUMN "shootId" TEXT;

-- AlterTable
ALTER TABLE "reels" ADD COLUMN "clientTopicId" TEXT;

-- CreateIndex
CREATE INDEX "client_topics_shootId_idx" ON "client_topics"("shootId");

-- CreateIndex
CREATE INDEX "reels_clientTopicId_idx" ON "reels"("clientTopicId");

-- AddForeignKey
ALTER TABLE "client_topics" ADD CONSTRAINT "client_topics_shootId_fkey" FOREIGN KEY ("shootId") REFERENCES "shoots"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reels" ADD CONSTRAINT "reels_clientTopicId_fkey" FOREIGN KEY ("clientTopicId") REFERENCES "client_topics"("id") ON DELETE SET NULL ON UPDATE CASCADE;
