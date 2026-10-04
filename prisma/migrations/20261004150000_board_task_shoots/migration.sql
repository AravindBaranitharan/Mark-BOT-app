-- CreateTable
CREATE TABLE "_BoardTaskShoots" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_BoardTaskShoots_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE INDEX "_BoardTaskShoots_B_index" ON "_BoardTaskShoots"("B");

-- AddForeignKey
ALTER TABLE "_BoardTaskShoots" ADD CONSTRAINT "_BoardTaskShoots_A_fkey" FOREIGN KEY ("A") REFERENCES "board_tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_BoardTaskShoots" ADD CONSTRAINT "_BoardTaskShoots_B_fkey" FOREIGN KEY ("B") REFERENCES "shoots"("id") ON DELETE CASCADE ON UPDATE CASCADE;

