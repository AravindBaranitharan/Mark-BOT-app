-- AlterTable: add the week a task belongs to. Added nullable, backfilled, then
-- made required so existing rows don't block the migration.
ALTER TABLE "board_tasks" ADD COLUMN "weekStart" DATE;

-- Backfill with the Monday (India time) of the week each task was completed, or
-- created if it is still open. Open tasks move to the current week the first
-- time their client's board is opened, so only the history is set here.
UPDATE "board_tasks"
SET "weekStart" = date_trunc(
  'week',
  (COALESCE("completedAt", "createdAt") AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Kolkata'
)::date;

ALTER TABLE "board_tasks" ALTER COLUMN "weekStart" SET NOT NULL;

-- CreateTable
CREATE TABLE "_BoardTaskReels" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_BoardTaskReels_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE INDEX "_BoardTaskReels_B_index" ON "_BoardTaskReels"("B");

-- CreateIndex
CREATE INDEX "board_tasks_clientId_weekStart_idx" ON "board_tasks"("clientId", "weekStart");

-- AddForeignKey
ALTER TABLE "_BoardTaskReels" ADD CONSTRAINT "_BoardTaskReels_A_fkey" FOREIGN KEY ("A") REFERENCES "board_tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_BoardTaskReels" ADD CONSTRAINT "_BoardTaskReels_B_fkey" FOREIGN KEY ("B") REFERENCES "reels"("id") ON DELETE CASCADE ON UPDATE CASCADE;

