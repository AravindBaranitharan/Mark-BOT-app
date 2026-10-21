-- CreateTable
CREATE TABLE "client_teams" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "client_teams_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "client_teams_teamId_idx" ON "client_teams"("teamId");

-- CreateIndex
CREATE UNIQUE INDEX "client_teams_clientId_teamId_key" ON "client_teams"("clientId", "teamId");

-- AddForeignKey
ALTER TABLE "client_teams" ADD CONSTRAINT "client_teams_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_teams" ADD CONSTRAINT "client_teams_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;
