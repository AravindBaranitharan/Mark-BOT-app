-- AlterTable
ALTER TABLE "notifications" ADD COLUMN "link" TEXT;

-- AlterTable
ALTER TABLE "shoot_reschedule_requests" ADD COLUMN "status" TEXT NOT NULL DEFAULT 'pending',
ADD COLUMN "responseNote" TEXT,
ADD COLUMN "resolvedAt" TIMESTAMP(3),
ADD COLUMN "resolvedById" TEXT;

-- AlterTable
ALTER TABLE "scripts" ADD COLUMN "sharedWithClientAt" TIMESTAMP(3);

-- Keep today's behaviour: scripts already visible to clients stay shared
UPDATE "scripts" SET "sharedWithClientAt" = "updatedAt" WHERE "status" IN ('Final Draft', 'Approved');

-- AlterTable
ALTER TABLE "invoices" ADD COLUMN "viewedByClientAt" TIMESTAMP(3),
ADD COLUMN "reminderSentAt" TIMESTAMP(3),
ADD COLUMN "overdueNotifiedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "content_comments" ADD COLUMN "staffSeenAt" TIMESTAMP(3);

-- Requests created before this migration whose shoot has moved on are already handled.
-- We cannot tell whether staff accepted them, so they are closed rather than accepted.
UPDATE "shoot_reschedule_requests" r SET "status" = 'closed', "resolvedAt" = NOW()
FROM "shoots" s
WHERE r."shootId" = s."id" AND (s."status" <> 'scheduled' OR s."date" <> r."originalDate");
