-- CreateTable
CREATE TABLE "board_task_comments" (
    "id" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "organizationId" TEXT,
    "taskId" TEXT NOT NULL,
    "authorId" TEXT,

    CONSTRAINT "board_task_comments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "board_task_comments_taskId_createdAt_idx" ON "board_task_comments"("taskId", "createdAt");

-- CreateIndex
CREATE INDEX "board_task_comments_organizationId_idx" ON "board_task_comments"("organizationId");

-- AddForeignKey
ALTER TABLE "board_task_comments" ADD CONSTRAINT "board_task_comments_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "board_task_comments" ADD CONSTRAINT "board_task_comments_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "board_tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "board_task_comments" ADD CONSTRAINT "board_task_comments_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

