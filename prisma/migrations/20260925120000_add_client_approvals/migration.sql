-- AlterTable
ALTER TABLE "topics" ADD COLUMN "clientApprovalStatus" TEXT,
ADD COLUMN "clientApprovalNote" TEXT,
ADD COLUMN "clientApprovedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "reels" ADD COLUMN "clientApprovalStatus" TEXT,
ADD COLUMN "clientApprovalNote" TEXT,
ADD COLUMN "clientApprovedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "scripts" ADD COLUMN "clientApprovalStatus" TEXT,
ADD COLUMN "clientApprovalNote" TEXT,
ADD COLUMN "clientApprovedAt" TIMESTAMP(3);
