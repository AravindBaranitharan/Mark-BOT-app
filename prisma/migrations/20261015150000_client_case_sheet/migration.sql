-- CreateTable
CREATE TABLE "client_case_sheets" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "updatedById" TEXT,
    "organizationId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "client_case_sheets_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "client_case_sheets_clientId_key" ON "client_case_sheets"("clientId");

-- CreateIndex
CREATE INDEX "client_case_sheets_organizationId_idx" ON "client_case_sheets"("organizationId");

-- AddForeignKey
ALTER TABLE "client_case_sheets" ADD CONSTRAINT "client_case_sheets_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_case_sheets" ADD CONSTRAINT "client_case_sheets_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
