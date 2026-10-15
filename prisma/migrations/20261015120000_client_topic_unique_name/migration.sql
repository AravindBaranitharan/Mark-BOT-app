-- Make "same topic name in the same client and month" a database guarantee. The API checked for
-- duplicates with a read-then-write, so two simultaneous requests could both insert the name.

-- 1. Add the key (nullable while we fill it in)
ALTER TABLE "client_topics" ADD COLUMN "nameKey" TEXT;

-- 2. Fill it from the existing names: lowercase, trimmed, runs of whitespace collapsed
UPDATE "client_topics"
SET "nameKey" = lower(regexp_replace(trim("name"), '\s+', ' ', 'g'));

-- 3. If duplicates already exist, keep the oldest as it is and number the later ones
--    ("Name (2)", "Name (3)") so the unique index below can be created without losing any rows.
--    The row's own id is appended too, so a rename can never collide with a name already there.
WITH ranked AS (
  SELECT "id",
         row_number() OVER (PARTITION BY "clientId", "month", "nameKey" ORDER BY "createdAt", "id") AS rn
  FROM "client_topics"
)
UPDATE "client_topics" t
SET "name" = t."name" || ' (' || ranked.rn || '-' || right(t."id", 4) || ')',
    "nameKey" = lower(regexp_replace(trim(t."name" || ' (' || ranked.rn || '-' || right(t."id", 4) || ')'), '\s+', ' ', 'g'))
FROM ranked
WHERE t."id" = ranked."id" AND ranked.rn > 1;

-- 4. Lock it in
ALTER TABLE "client_topics" ALTER COLUMN "nameKey" SET NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "client_topics_clientId_month_nameKey_key" ON "client_topics"("clientId", "month", "nameKey");
