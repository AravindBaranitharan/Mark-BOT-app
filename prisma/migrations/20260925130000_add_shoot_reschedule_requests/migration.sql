-- CreateTable
CREATE TABLE "shoot_reschedule_requests" (
    "id" TEXT NOT NULL,
    "shootId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "originalDate" TIMESTAMP(3) NOT NULL,
    "requestedDate" TIMESTAMP(3) NOT NULL,
    "reason" TEXT,
    "organizationId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shoot_reschedule_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "shoot_reschedule_requests_shootId_idx" ON "shoot_reschedule_requests"("shootId");

-- CreateIndex
CREATE INDEX "shoot_reschedule_requests_clientId_idx" ON "shoot_reschedule_requests"("clientId");

-- CreateIndex
CREATE INDEX "shoot_reschedule_requests_organizationId_idx" ON "shoot_reschedule_requests"("organizationId");

-- AddForeignKey
ALTER TABLE "shoot_reschedule_requests" ADD CONSTRAINT "shoot_reschedule_requests_shootId_fkey" FOREIGN KEY ("shootId") REFERENCES "shoots"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shoot_reschedule_requests" ADD CONSTRAINT "shoot_reschedule_requests_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shoot_reschedule_requests" ADD CONSTRAINT "shoot_reschedule_requests_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
