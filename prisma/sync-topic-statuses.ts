/**
 * One-off backfill: sets every topic's status from its reels (same rule the app applies when a
 * reel changes, see src/lib/client-topics/status-sync.ts). Safe to run again.
 */
import { PrismaClient } from "@prisma/client";
import { syncTopicStatuses } from "../src/lib/client-topics/status-sync-server";

const prisma = new PrismaClient();

async function main() {
  const topics = await prisma.clientTopic.findMany({
    where: { reels: { some: {} } },
    select: { id: true },
  });
  const changed = await syncTopicStatuses(prisma, topics.map((t) => t.id));
  console.log(`Checked ${topics.length} topics with reels, updated ${changed}.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
