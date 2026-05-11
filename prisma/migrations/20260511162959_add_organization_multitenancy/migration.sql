-- CreateEnum
CREATE TYPE "OrganizationStatus" AS ENUM ('TRIAL', 'ACTIVE', 'SUSPENDED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "OrganizationPlan" AS ENUM ('STARTER', 'PROFESSIONAL', 'ENTERPRISE');

-- AlterEnum
ALTER TYPE "UserRole" ADD VALUE 'SUPER_ADMIN';

-- AlterTable
ALTER TABLE "activity_logs" ADD COLUMN     "organizationId" TEXT;

-- AlterTable
ALTER TABLE "approvals" ADD COLUMN     "organizationId" TEXT;

-- AlterTable
ALTER TABLE "assets" ADD COLUMN     "organizationId" TEXT;

-- AlterTable
ALTER TABLE "attendances" ADD COLUMN     "organizationId" TEXT;

-- AlterTable
ALTER TABLE "calendar_events" ADD COLUMN     "organizationId" TEXT;

-- AlterTable
ALTER TABLE "client_accounts" ADD COLUMN     "organizationId" TEXT;

-- AlterTable
ALTER TABLE "clients" ADD COLUMN     "organizationId" TEXT;

-- AlterTable
ALTER TABLE "comments" ADD COLUMN     "organizationId" TEXT;

-- AlterTable
ALTER TABLE "content_comments" ADD COLUMN     "organizationId" TEXT;

-- AlterTable
ALTER TABLE "daily_todos" ADD COLUMN     "organizationId" TEXT;

-- AlterTable
ALTER TABLE "deadlines" ADD COLUMN     "organizationId" TEXT;

-- AlterTable
ALTER TABLE "defaulter_excusals" ADD COLUMN     "organizationId" TEXT;

-- AlterTable
ALTER TABLE "file_uploads" ADD COLUMN     "organizationId" TEXT;

-- AlterTable
ALTER TABLE "hourly_check_ins" ADD COLUMN     "organizationId" TEXT;

-- AlterTable
ALTER TABLE "invoices" ADD COLUMN     "organizationId" TEXT;

-- AlterTable
ALTER TABLE "leave_requests" ADD COLUMN     "organizationId" TEXT;

-- AlterTable
ALTER TABLE "monthly_leave_balances" ADD COLUMN     "organizationId" TEXT;

-- AlterTable
ALTER TABLE "notifications" ADD COLUMN     "organizationId" TEXT;

-- AlterTable
ALTER TABLE "permission_requests" ADD COLUMN     "organizationId" TEXT;

-- AlterTable
ALTER TABLE "pipelines" ADD COLUMN     "organizationId" TEXT;

-- AlterTable
ALTER TABLE "projects" ADD COLUMN     "organizationId" TEXT;

-- AlterTable
ALTER TABLE "reels" ADD COLUMN     "organizationId" TEXT;

-- AlterTable
ALTER TABLE "salary_advances" ADD COLUMN     "organizationId" TEXT;

-- AlterTable
ALTER TABLE "salary_records" ADD COLUMN     "organizationId" TEXT;

-- AlterTable
ALTER TABLE "scripts" ADD COLUMN     "organizationId" TEXT;

-- AlterTable
ALTER TABLE "shoot_stages" ADD COLUMN     "organizationId" TEXT;

-- AlterTable
ALTER TABLE "shoots" ADD COLUMN     "organizationId" TEXT;

-- AlterTable
ALTER TABLE "tasks" ADD COLUMN     "organizationId" TEXT;

-- AlterTable
ALTER TABLE "teams" ADD COLUMN     "organizationId" TEXT;

-- AlterTable
ALTER TABLE "topics" ADD COLUMN     "organizationId" TEXT;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "organizationId" TEXT;

-- AlterTable
ALTER TABLE "videos" ADD COLUMN     "organizationId" TEXT;

-- CreateTable
CREATE TABLE "organizations" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "status" "OrganizationStatus" NOT NULL DEFAULT 'TRIAL',
    "plan" "OrganizationPlan" NOT NULL DEFAULT 'STARTER',
    "seatLimit" INTEGER NOT NULL DEFAULT 10,
    "trialEndsAt" TIMESTAMP(3),
    "suspendedAt" TIMESTAMP(3),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "organizations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "organizations_slug_key" ON "organizations"("slug");

-- CreateIndex
CREATE INDEX "organizations_status_idx" ON "organizations"("status");

-- CreateIndex
CREATE INDEX "activity_logs_organizationId_idx" ON "activity_logs"("organizationId");

-- CreateIndex
CREATE INDEX "approvals_organizationId_idx" ON "approvals"("organizationId");

-- CreateIndex
CREATE INDEX "assets_organizationId_idx" ON "assets"("organizationId");

-- CreateIndex
CREATE INDEX "attendances_organizationId_idx" ON "attendances"("organizationId");

-- CreateIndex
CREATE INDEX "calendar_events_organizationId_idx" ON "calendar_events"("organizationId");

-- CreateIndex
CREATE INDEX "client_accounts_organizationId_idx" ON "client_accounts"("organizationId");

-- CreateIndex
CREATE INDEX "clients_organizationId_idx" ON "clients"("organizationId");

-- CreateIndex
CREATE INDEX "comments_organizationId_idx" ON "comments"("organizationId");

-- CreateIndex
CREATE INDEX "content_comments_organizationId_idx" ON "content_comments"("organizationId");

-- CreateIndex
CREATE INDEX "daily_todos_organizationId_idx" ON "daily_todos"("organizationId");

-- CreateIndex
CREATE INDEX "deadlines_organizationId_idx" ON "deadlines"("organizationId");

-- CreateIndex
CREATE INDEX "defaulter_excusals_organizationId_idx" ON "defaulter_excusals"("organizationId");

-- CreateIndex
CREATE INDEX "file_uploads_organizationId_idx" ON "file_uploads"("organizationId");

-- CreateIndex
CREATE INDEX "hourly_check_ins_organizationId_idx" ON "hourly_check_ins"("organizationId");

-- CreateIndex
CREATE INDEX "invoices_organizationId_idx" ON "invoices"("organizationId");

-- CreateIndex
CREATE INDEX "leave_requests_organizationId_idx" ON "leave_requests"("organizationId");

-- CreateIndex
CREATE INDEX "monthly_leave_balances_organizationId_idx" ON "monthly_leave_balances"("organizationId");

-- CreateIndex
CREATE INDEX "notifications_organizationId_idx" ON "notifications"("organizationId");

-- CreateIndex
CREATE INDEX "permission_requests_organizationId_idx" ON "permission_requests"("organizationId");

-- CreateIndex
CREATE INDEX "pipelines_organizationId_idx" ON "pipelines"("organizationId");

-- CreateIndex
CREATE INDEX "projects_organizationId_idx" ON "projects"("organizationId");

-- CreateIndex
CREATE INDEX "reels_organizationId_idx" ON "reels"("organizationId");

-- CreateIndex
CREATE INDEX "salary_advances_organizationId_idx" ON "salary_advances"("organizationId");

-- CreateIndex
CREATE INDEX "salary_records_organizationId_idx" ON "salary_records"("organizationId");

-- CreateIndex
CREATE INDEX "scripts_organizationId_idx" ON "scripts"("organizationId");

-- CreateIndex
CREATE INDEX "shoot_stages_organizationId_idx" ON "shoot_stages"("organizationId");

-- CreateIndex
CREATE INDEX "shoots_organizationId_idx" ON "shoots"("organizationId");

-- CreateIndex
CREATE INDEX "tasks_organizationId_idx" ON "tasks"("organizationId");

-- CreateIndex
CREATE INDEX "teams_organizationId_idx" ON "teams"("organizationId");

-- CreateIndex
CREATE INDEX "topics_organizationId_idx" ON "topics"("organizationId");

-- CreateIndex
CREATE INDEX "users_organizationId_idx" ON "users"("organizationId");

-- CreateIndex
CREATE INDEX "videos_organizationId_idx" ON "videos"("organizationId");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "teams" ADD CONSTRAINT "teams_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clients" ADD CONSTRAINT "clients_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_accounts" ADD CONSTRAINT "client_accounts_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shoots" ADD CONSTRAINT "shoots_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "videos" ADD CONSTRAINT "videos_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pipelines" ADD CONSTRAINT "pipelines_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assets" ADD CONSTRAINT "assets_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "salary_advances" ADD CONSTRAINT "salary_advances_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "salary_records" ADD CONSTRAINT "salary_records_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comments" ADD CONSTRAINT "comments_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "calendar_events" ADD CONSTRAINT "calendar_events_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "file_uploads" ADD CONSTRAINT "file_uploads_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deadlines" ADD CONSTRAINT "deadlines_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shoot_stages" ADD CONSTRAINT "shoot_stages_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_todos" ADD CONSTRAINT "daily_todos_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "topics" ADD CONSTRAINT "topics_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reels" ADD CONSTRAINT "reels_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_logs" ADD CONSTRAINT "activity_logs_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendances" ADD CONSTRAINT "attendances_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hourly_check_ins" ADD CONSTRAINT "hourly_check_ins_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "permission_requests" ADD CONSTRAINT "permission_requests_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "defaulter_excusals" ADD CONSTRAINT "defaulter_excusals_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "monthly_leave_balances" ADD CONSTRAINT "monthly_leave_balances_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scripts" ADD CONSTRAINT "scripts_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "content_comments" ADD CONSTRAINT "content_comments_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- =====================================================================
-- BACKFILL: assign all existing data to a default "Markbot Internal" org
-- =====================================================================

-- 1. Create the default organization for existing data
INSERT INTO "organizations" ("id", "name", "slug", "status", "plan", "seatLimit", "createdAt", "updatedAt")
VALUES (
  'org_markbot_internal',
  'Markbot Internal',
  'markbot-internal',
  'ACTIVE',
  'ENTERPRISE',
  100,
  NOW(),
  NOW()
);

-- 2. Backfill every tenant-scoped table. SUPER_ADMIN users will be detached afterwards.
UPDATE "users" SET "organizationId" = 'org_markbot_internal' WHERE "organizationId" IS NULL;
UPDATE "teams" SET "organizationId" = 'org_markbot_internal' WHERE "organizationId" IS NULL;
UPDATE "clients" SET "organizationId" = 'org_markbot_internal' WHERE "organizationId" IS NULL;
UPDATE "client_accounts" SET "organizationId" = 'org_markbot_internal' WHERE "organizationId" IS NULL;
UPDATE "shoots" SET "organizationId" = 'org_markbot_internal' WHERE "organizationId" IS NULL;
UPDATE "videos" SET "organizationId" = 'org_markbot_internal' WHERE "organizationId" IS NULL;
UPDATE "projects" SET "organizationId" = 'org_markbot_internal' WHERE "organizationId" IS NULL;
UPDATE "tasks" SET "organizationId" = 'org_markbot_internal' WHERE "organizationId" IS NULL;
UPDATE "pipelines" SET "organizationId" = 'org_markbot_internal' WHERE "organizationId" IS NULL;
UPDATE "assets" SET "organizationId" = 'org_markbot_internal' WHERE "organizationId" IS NULL;
UPDATE "invoices" SET "organizationId" = 'org_markbot_internal' WHERE "organizationId" IS NULL;
UPDATE "salary_advances" SET "organizationId" = 'org_markbot_internal' WHERE "organizationId" IS NULL;
UPDATE "salary_records" SET "organizationId" = 'org_markbot_internal' WHERE "organizationId" IS NULL;
UPDATE "comments" SET "organizationId" = 'org_markbot_internal' WHERE "organizationId" IS NULL;
UPDATE "notifications" SET "organizationId" = 'org_markbot_internal' WHERE "organizationId" IS NULL;
UPDATE "calendar_events" SET "organizationId" = 'org_markbot_internal' WHERE "organizationId" IS NULL;
UPDATE "file_uploads" SET "organizationId" = 'org_markbot_internal' WHERE "organizationId" IS NULL;
UPDATE "approvals" SET "organizationId" = 'org_markbot_internal' WHERE "organizationId" IS NULL;
UPDATE "deadlines" SET "organizationId" = 'org_markbot_internal' WHERE "organizationId" IS NULL;
UPDATE "shoot_stages" SET "organizationId" = 'org_markbot_internal' WHERE "organizationId" IS NULL;
UPDATE "daily_todos" SET "organizationId" = 'org_markbot_internal' WHERE "organizationId" IS NULL;
UPDATE "topics" SET "organizationId" = 'org_markbot_internal' WHERE "organizationId" IS NULL;
UPDATE "reels" SET "organizationId" = 'org_markbot_internal' WHERE "organizationId" IS NULL;
UPDATE "activity_logs" SET "organizationId" = 'org_markbot_internal' WHERE "organizationId" IS NULL;
UPDATE "attendances" SET "organizationId" = 'org_markbot_internal' WHERE "organizationId" IS NULL;
UPDATE "hourly_check_ins" SET "organizationId" = 'org_markbot_internal' WHERE "organizationId" IS NULL;
UPDATE "leave_requests" SET "organizationId" = 'org_markbot_internal' WHERE "organizationId" IS NULL;
UPDATE "permission_requests" SET "organizationId" = 'org_markbot_internal' WHERE "organizationId" IS NULL;
UPDATE "defaulter_excusals" SET "organizationId" = 'org_markbot_internal' WHERE "organizationId" IS NULL;
UPDATE "monthly_leave_balances" SET "organizationId" = 'org_markbot_internal' WHERE "organizationId" IS NULL;
UPDATE "scripts" SET "organizationId" = 'org_markbot_internal' WHERE "organizationId" IS NULL;
UPDATE "content_comments" SET "organizationId" = 'org_markbot_internal' WHERE "organizationId" IS NULL;

-- NOTE: We intentionally do NOT promote the SUPER_ADMIN user in this migration.
-- Postgres forbids using a newly-added enum value in the same transaction (error 55P04).
-- The `db:seed:superadmin` script handles promotion in a separate transaction after this migration commits.

