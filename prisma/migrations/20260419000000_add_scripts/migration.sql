-- CreateTable
CREATE TABLE "scripts" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "clientName" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'Draft',
    "platform" TEXT,
    "tone" TEXT,
    "language" TEXT,
    "durationSec" INTEGER,
    "team" TEXT NOT NULL DEFAULT 'Internal',
    "version" TEXT NOT NULL DEFAULT 'v1.0',
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "scripts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "scripts_createdById_idx" ON "scripts"("createdById");

-- AddForeignKey
ALTER TABLE "scripts" ADD CONSTRAINT "scripts_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
