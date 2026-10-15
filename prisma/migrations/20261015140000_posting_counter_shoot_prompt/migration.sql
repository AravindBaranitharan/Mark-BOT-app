-- AlterTable: remember that the "ask the client for shoot availability" prompt was sent for this
-- client and video month, so it goes out once however many posts go live afterwards.
ALTER TABLE "client_posting_month_counters" ADD COLUMN "shootPromptSentAt" TIMESTAMP(3);
