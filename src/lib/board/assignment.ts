import { listAssignableUsers } from "@/lib/board/access";
import type { BoardCaller } from "@/lib/board/guard";

/**
 * Decide whether the caller may set a task's assignee to `requestedId`.
 * Returns an error message, or null when the change is allowed.
 *
 * - Team Leads and above: any staff member assigned to this client.
 * - Everyone else: only themselves or nobody, and only on a task that is
 *   unassigned or already theirs (they cannot take work off a colleague).
 */
export async function checkAssigneeChange(
  caller: BoardCaller,
  clientId: string,
  requestedId: string | null,
  currentId: string | null,
): Promise<string | null> {
  if (requestedId === currentId) return null; // nothing changes
  if (requestedId === null && !caller.isLead && currentId !== caller.userId) {
    return "You can only unassign tasks that are assigned to you";
  }

  if (!caller.isLead) {
    if (requestedId !== null && requestedId !== caller.userId) {
      return "You can only assign tasks to yourself";
    }
    if (currentId !== null && currentId !== caller.userId) {
      return "This task is assigned to someone else";
    }
    return null;
  }

  if (requestedId === null) return null;
  const assignable = await listAssignableUsers(clientId);
  if (!assignable.some((u) => u.id === requestedId)) {
    return "That person is not assigned to this client";
  }
  return null;
}
