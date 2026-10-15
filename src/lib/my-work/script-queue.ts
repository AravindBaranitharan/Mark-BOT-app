// Pure rules for the shared script-writing queue — no database, safe for client code.
// Script writing is a queue: any script writer on the client's team can claim a topic
// nobody has been assigned yet. Managers still assign directly through the topic PUT.
import { WRITER_EDITABLE_SCRIPT_STATUSES, WRITER_SCRIPT_STATUSES } from "../client-topics/constants";
import { functionsForTitle } from "../work-roles/resolve";

export interface QueueTopic {
  scriptWriterId: string | null;
  status: string;
  scriptStatus: string;
}

/** A topic is in the open queue when nobody owns it, it isn't rejected and its script isn't locked. */
export function canClaimTopic(topic: QueueTopic): boolean {
  return (
    topic.scriptWriterId == null &&
    topic.status !== "rejected" &&
    WRITER_EDITABLE_SCRIPT_STATUSES.includes(topic.scriptStatus)
  );
}

/**
 * A writer may hand a topic back to the queue only while it is still theirs and the script
 * is draft or in review. Once a manager has acted on it (changes requested, approved, ...)
 * it stays with them.
 */
export function canReleaseTopic(topic: Pick<QueueTopic, "scriptWriterId" | "scriptStatus">, userId: string): boolean {
  return topic.scriptWriterId === userId && WRITER_SCRIPT_STATUSES.includes(topic.scriptStatus);
}

/**
 * Teams in which a person works the script queue: they hold the script-writer function by
 * team title and are not the team's manager (managers assign instead of claiming).
 */
export function scriptWriterTeamIds(
  memberships: { teamId: string; role: string; title?: string | null }[],
): string[] {
  return memberships
    .filter((m) => m.role !== "manager" && functionsForTitle(m.title).includes("script_writer"))
    .map((m) => m.teamId);
}
