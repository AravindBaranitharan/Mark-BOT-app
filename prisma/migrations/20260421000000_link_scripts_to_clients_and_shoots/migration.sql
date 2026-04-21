ALTER TABLE "scripts" ADD COLUMN "clientId" TEXT;
ALTER TABLE "scripts" ADD COLUMN "shootId" TEXT;

CREATE INDEX "scripts_clientId_idx" ON "scripts"("clientId");
CREATE INDEX "scripts_shootId_idx" ON "scripts"("shootId");

ALTER TABLE "scripts"
  ADD CONSTRAINT "scripts_clientId_fkey"
  FOREIGN KEY ("clientId") REFERENCES "clients"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "scripts"
  ADD CONSTRAINT "scripts_shootId_fkey"
  FOREIGN KEY ("shootId") REFERENCES "shoots"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
