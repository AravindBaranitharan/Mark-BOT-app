import { UserRole } from "@prisma/client";

/**
 * Who may approve, reject or reclassify whose leave request. No server imports,
 * so the API routes and the attendance screens apply exactly the same rule.
 *
 *  - Nobody decides their own request.
 *  - A Project Manager's (or Director's) request can only be decided by a
 *    Director, because a Project Manager is not their own or a peer's approver.
 *  - Everyone else's request can be decided by a Director or Project Manager.
 */

/** Requesters whose leave only a Director may decide. */
const DIRECTOR_ONLY_REQUESTERS: string[] = [
  UserRole.PROJECT_MANAGER,
  UserRole.DIRECTOR,
];

interface Person {
  id: string;
  role: string;
}

export function leaveDecisionDeniedMessage(
  approver: Person,
  requester: Person,
): string | null {
  if (approver.id && approver.id === requester.id) {
    return "You can't approve or reject your own leave request";
  }
  if (DIRECTOR_ONLY_REQUESTERS.includes(requester.role)) {
    return approver.role === UserRole.DIRECTOR
      ? null
      : "Only a Director can approve a Project Manager's or Director's leave request";
  }
  return approver.role === UserRole.DIRECTOR ||
    approver.role === UserRole.PROJECT_MANAGER
    ? null
    : "You do not have permission to approve leave requests";
}

export function canDecideLeaveRequest(
  approver: Person,
  requester: Person,
): boolean {
  return leaveDecisionDeniedMessage(approver, requester) === null;
}
