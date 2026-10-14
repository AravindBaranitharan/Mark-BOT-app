-- CreateTable
CREATE TABLE "client_topics" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "type" TEXT,
    "createdById" TEXT,
    "organizationId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "client_topics_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "client_topics_clientId_month_idx" ON "client_topics"("clientId", "month");

-- CreateIndex
CREATE INDEX "client_topics_organizationId_idx" ON "client_topics"("organizationId");

-- AddForeignKey
ALTER TABLE "client_topics" ADD CONSTRAINT "client_topics_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_topics" ADD CONSTRAINT "client_topics_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
