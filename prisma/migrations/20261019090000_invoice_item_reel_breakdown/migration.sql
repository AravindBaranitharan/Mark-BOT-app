-- AlterTable
ALTER TABLE "invoice_items" ADD COLUMN     "kind" TEXT NOT NULL DEFAULT 'service',
ADD COLUMN     "reelId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "invoice_items_reelId_key" ON "invoice_items"("reelId");

-- AddForeignKey
ALTER TABLE "invoice_items" ADD CONSTRAINT "invoice_items_reelId_fkey" FOREIGN KEY ("reelId") REFERENCES "reels"("id") ON DELETE SET NULL ON UPDATE CASCADE;

