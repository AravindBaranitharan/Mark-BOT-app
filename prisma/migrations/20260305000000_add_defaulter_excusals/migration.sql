-- CreateTable
CREATE TABLE "defaulter_excusals" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "excusedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "defaulter_excusals_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "defaulter_excusals_userId_date_key" ON "defaulter_excusals"("userId", "date");

-- CreateIndex
CREATE INDEX "defaulter_excusals_date_idx" ON "defaulter_excusals"("date");

-- AddForeignKey
ALTER TABLE "defaulter_excusals" ADD CONSTRAINT "defaulter_excusals_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
