-- CreateTable
CREATE TABLE "_BoardTaskTopics" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_BoardTaskTopics_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE INDEX "_BoardTaskTopics_B_index" ON "_BoardTaskTopics"("B");

-- AddForeignKey
ALTER TABLE "_BoardTaskTopics" ADD CONSTRAINT "_BoardTaskTopics_A_fkey" FOREIGN KEY ("A") REFERENCES "board_tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_BoardTaskTopics" ADD CONSTRAINT "_BoardTaskTopics_B_fkey" FOREIGN KEY ("B") REFERENCES "client_topics"("id") ON DELETE CASCADE ON UPDATE CASCADE;
