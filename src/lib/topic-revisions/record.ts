import { Prisma } from "@prisma/client";
import { logger } from "@/lib/logger";
import { planTopicRevisions, type PlannedRevisionChange, type TopicSnapshot } from "./plan";

// Accepts the prisma client or a transaction client
type RevisionDb = { clientTopicRevision: any };

interface RecordInput {
  topicId: string;
  before: TopicSnapshot;
  after: TopicSnapshot;
  userId: string | null;
}

async function writeChange(
  db: RevisionDb,
  topicId: string,
  change: PlannedRevisionChange,
  userId: string | null,
) {
  const latest = await db.clientTopicRevision.findFirst({
    where: { topicId, kind: change.kind },
    orderBy: { version: "desc" },
    select: { version: true, content: true },
  });
  // The same save twice in a row must not leave two identical versions
  if (latest && latest.content === change.next.content) return;

  let version = (latest?.version ?? 0) + 1;
  const rows: Prisma.ClientTopicRevisionCreateManyInput[] = [];
  if (!latest && change.previous) {
    // First edit of a topic with no history: keep the original as version 1
    rows.push({
      topicId,
      kind: change.kind,
      version: version++,
      content: change.previous.content,
      status: change.previous.status,
      changedById: null,
      note: "Original",
    });
  }
  rows.push({
    topicId,
    kind: change.kind,
    version,
    content: change.next.content,
    status: change.next.status,
    changedById: userId,
  });

  for (const row of rows) {
    await db.clientTopicRevision.create({ data: row });
  }
}

/**
 * Record revisions for one topic edit. Writes a "script" revision when the script text
 * changed and a "topic" revision when name/description changed.
 *
 * Meant to run AFTER the topic update, outside its transaction: a failure here is
 * logged and swallowed so history can never fail or block a save. Two saves racing
 * for the same version hit the unique (topicId, kind, version) index; the loser
 * retries once with a fresh version number and then gives up quietly. Do not pass a
 * Postgres transaction client here: a unique violation aborts the whole transaction,
 * so the retry could not work.
 */
export async function recordTopicRevisions(db: RevisionDb, input: RecordInput): Promise<void> {
  try {
    for (const change of planTopicRevisions(input.before, input.after)) {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          await writeChange(db, input.topicId, change, input.userId);
          break;
        } catch (error) {
          const duplicate =
            error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
          if (!duplicate) throw error;
          if (attempt === 1) logger.error("Topic revision version collision, skipped:", input.topicId);
        }
      }
    }
  } catch (error) {
    logger.error("Record topic revision error:", error);
  }
}
