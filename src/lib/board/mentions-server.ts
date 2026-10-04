import { listAssignableUsers } from "@/lib/board/access";
import {
  keepOnlyAllowedMentions,
  mentionsToPlainText,
  parseMentionIds,
} from "@/lib/board/mentions";
import { notifyUsers } from "@/lib/notifications/notify";

/**
 * People who can be @mentioned on a client's board: exactly the staff who can
 * open it (the client's team, its social media manager and designer, plus
 * Directors and Project Managers).
 */
export async function resolveMentionableIds(
  clientId: string,
): Promise<Set<string>> {
  const users = await listAssignableUsers(clientId);
  return new Set(users.map((u) => u.id));
}

/**
 * Drop mention tokens for people who aren't on this board. Returns the
 * cleaned body and the ids that are really mentioned.
 */
export async function sanitizeCommentMentions(
  clientId: string,
  body: string,
): Promise<{ body: string; mentionedIds: string[] }> {
  if (parseMentionIds(body).length === 0) return { body, mentionedIds: [] };
  const allowed = await resolveMentionableIds(clientId);
  const cleaned = keepOnlyAllowedMentions(body, allowed);
  return { body: cleaned, mentionedIds: parseMentionIds(cleaned) };
}

/**
 * Notify people newly mentioned in a comment. On an edit, pass the ids that
 * were already mentioned so nobody is pinged twice. Never notifies the author.
 */
export async function notifyMentionedUsers(input: {
  clientId: string;
  taskId: string;
  taskTitle: string;
  authorId: string;
  authorName: string;
  body: string;
  mentionedIds: string[];
  alreadyMentionedIds?: string[];
}) {
  const skip = new Set([input.authorId, ...(input.alreadyMentionedIds ?? [])]);
  const recipients = input.mentionedIds.filter((id) => !skip.has(id));
  if (recipients.length === 0) return;

  const plain = mentionsToPlainText(input.body).replace(/\s+/g, " ").trim();
  const snippet = plain.length > 120 ? `${plain.slice(0, 117)}...` : plain;

  await notifyUsers(recipients, {
    type: "COMMENT_ADDED",
    title: `${input.authorName} mentioned you`,
    message: `On "${input.taskTitle}": ${snippet}`,
    link: `/tasks?client=${encodeURIComponent(input.clientId)}&task=${encodeURIComponent(input.taskId)}`,
  });
}
