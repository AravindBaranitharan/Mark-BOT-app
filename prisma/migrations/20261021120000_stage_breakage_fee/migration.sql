-- CreateTable
CREATE TABLE "stage_breakage_fees" (
    "id" TEXT NOT NULL,
    "stage" TEXT NOT NULL,
    "amount" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "organizationId" TEXT,

    CONSTRAINT "stage_breakage_fees_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "stage_breakage_fees_organizationId_idx" ON "stage_breakage_fees"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "stage_breakage_fees_organizationId_stage_key" ON "stage_breakage_fees"("organizationId", "stage");

-- AddForeignKey
ALTER TABLE "stage_breakage_fees" ADD CONSTRAINT "stage_breakage_fees_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
