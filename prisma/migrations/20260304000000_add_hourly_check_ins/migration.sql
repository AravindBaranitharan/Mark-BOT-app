-- CreateTable
CREATE TABLE "hourly_check_ins" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "slotHour" INTEGER NOT NULL,
    "checkInAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "hourly_check_ins_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "hourly_check_ins_userId_date_slotHour_key" ON "hourly_check_ins"("userId", "date", "slotHour");

-- CreateIndex
CREATE INDEX "hourly_check_ins_userId_date_idx" ON "hourly_check_ins"("userId", "date");

-- AddForeignKey
ALTER TABLE "hourly_check_ins" ADD CONSTRAINT "hourly_check_ins_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
