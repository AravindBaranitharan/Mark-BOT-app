-- CreateTable
CREATE TABLE "client_voice_profiles" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "styleGuide" TEXT,
    "lastTrainedAt" TIMESTAMP(3),
    "sampleCount" INTEGER NOT NULL DEFAULT 0,
    "organizationId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "client_voice_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "client_voice_samples" (
    "id" TEXT NOT NULL,
    "profileId" TEXT NOT NULL,
    "title" TEXT,
    "content" TEXT NOT NULL,
    "organizationId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "client_voice_samples_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "client_voice_profiles_clientId_key" ON "client_voice_profiles"("clientId");

-- CreateIndex
CREATE INDEX "client_voice_profiles_organizationId_idx" ON "client_voice_profiles"("organizationId");

-- CreateIndex
CREATE INDEX "client_voice_samples_profileId_idx" ON "client_voice_samples"("profileId");

-- CreateIndex
CREATE INDEX "client_voice_samples_organizationId_idx" ON "client_voice_samples"("organizationId");

-- AddForeignKey
ALTER TABLE "client_voice_profiles" ADD CONSTRAINT "client_voice_profiles_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_voice_profiles" ADD CONSTRAINT "client_voice_profiles_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_voice_samples" ADD CONSTRAINT "client_voice_samples_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "client_voice_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_voice_samples" ADD CONSTRAINT "client_voice_samples_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
