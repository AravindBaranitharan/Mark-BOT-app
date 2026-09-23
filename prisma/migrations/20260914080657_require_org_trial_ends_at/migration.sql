/*
  Warnings:

  - Made the column `trialEndsAt` on table `organizations` required. This step will fail if there are existing NULL values in that column.

*/
-- Backfill: the 20260511162959 migration inserts "org_markbot_internal" without a
-- trialEndsAt, so on a fresh database that row is NULL and SET NOT NULL below fails.
UPDATE "organizations"
SET "trialEndsAt" = NOW() + INTERVAL '10 years'
WHERE "trialEndsAt" IS NULL;

-- AlterTable
ALTER TABLE "organizations" ALTER COLUMN "trialEndsAt" SET NOT NULL;
