-- AlterTable
ALTER TABLE "client_topics" ADD COLUMN "scriptWriterId" TEXT;

-- CreateIndex
CREATE INDEX "client_topics_scriptWriterId_idx" ON "client_topics"("scriptWriterId");

-- AddForeignKey
ALTER TABLE "client_topics" ADD CONSTRAINT "client_topics_scriptWriterId_fkey" FOREIGN KEY ("scriptWriterId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
