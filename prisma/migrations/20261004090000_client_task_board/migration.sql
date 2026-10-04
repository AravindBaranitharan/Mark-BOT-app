-- CreateEnum
CREATE TYPE "BoardTaskPriority" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'URGENT');

-- CreateTable
CREATE TABLE "board_columns" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "color" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,
    "isDone" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "organizationId" TEXT,
    "clientId" TEXT NOT NULL,

    CONSTRAINT "board_columns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "board_tasks" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "priority" "BoardTaskPriority" NOT NULL DEFAULT 'MEDIUM',
    "dueDate" TIMESTAMP(3),
    "position" INTEGER NOT NULL DEFAULT 0,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "organizationId" TEXT,
    "columnId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "assigneeId" TEXT,
    "creatorId" TEXT,

    CONSTRAINT "board_tasks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "board_columns_clientId_position_idx" ON "board_columns"("clientId", "position");

-- CreateIndex
CREATE INDEX "board_columns_organizationId_idx" ON "board_columns"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "board_columns_clientId_name_key" ON "board_columns"("clientId", "name");

-- CreateIndex
CREATE INDEX "board_tasks_columnId_position_idx" ON "board_tasks"("columnId", "position");

-- CreateIndex
CREATE INDEX "board_tasks_clientId_idx" ON "board_tasks"("clientId");

-- CreateIndex
CREATE INDEX "board_tasks_assigneeId_idx" ON "board_tasks"("assigneeId");

-- CreateIndex
CREATE INDEX "board_tasks_organizationId_idx" ON "board_tasks"("organizationId");

-- AddForeignKey
ALTER TABLE "board_columns" ADD CONSTRAINT "board_columns_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "board_columns" ADD CONSTRAINT "board_columns_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "board_tasks" ADD CONSTRAINT "board_tasks_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "board_tasks" ADD CONSTRAINT "board_tasks_columnId_fkey" FOREIGN KEY ("columnId") REFERENCES "board_columns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "board_tasks" ADD CONSTRAINT "board_tasks_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "board_tasks" ADD CONSTRAINT "board_tasks_assigneeId_fkey" FOREIGN KEY ("assigneeId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "board_tasks" ADD CONSTRAINT "board_tasks_creatorId_fkey" FOREIGN KEY ("creatorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
