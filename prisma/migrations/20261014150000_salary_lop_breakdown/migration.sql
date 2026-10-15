-- AlterTable: store the leave / Loss-of-Pay breakdown on each salary record
ALTER TABLE "salary_records"
  ADD COLUMN "leavesTaken"  INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "lopDays"      INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "lopDeduction" DECIMAL(65,30) NOT NULL DEFAULT 0;
