"use client";

import { Badge } from "@/components/ui/badge";

export type ClientApprovalStatus = "approved" | "changes_requested" | null | undefined;

export const POSTING_WITH_CHANGES_REQUESTED_MESSAGE =
  "The client requested changes on this video. Mark as posted anyway?";

/** Returns true when it is OK to mark the reel as posted (asks for confirmation if the client requested changes). */
export function confirmPostingReel(clientApprovalStatus: ClientApprovalStatus): boolean {
  if (clientApprovalStatus !== "changes_requested") return true;
  return window.confirm(POSTING_WITH_CHANGES_REQUESTED_MESSAGE);
}

interface ClientApprovalBadgeProps {
  status: ClientApprovalStatus;
  note?: string | null;
  className?: string;
}

/** Badge showing the client's approval decision; renders nothing when no decision was made. */
export function ClientApprovalBadge({ status, note, className }: ClientApprovalBadgeProps) {
  if (status === "approved") {
    return (
      <Badge
        className={`bg-green-100 text-green-800 hover:bg-green-100 ${className ?? ""}`}
        title={note ? `Client approved: ${note}` : "Approved by the client"}
      >
        Approved
      </Badge>
    );
  }
  if (status === "changes_requested") {
    return (
      <Badge
        className={`bg-amber-100 text-amber-800 hover:bg-amber-100 ${className ?? ""}`}
        title={note ? `Client requested changes: ${note}` : "Client requested changes"}
      >
        Changes requested
      </Badge>
    );
  }
  return null;
}

/** Note text shown under the badge when the client asked for changes. */
export function ClientApprovalNote({
  status,
  note,
}: {
  status: ClientApprovalStatus;
  note?: string | null;
}) {
  if (status !== "changes_requested" || !note) return null;
  return (
    <p className="text-xs text-amber-700 whitespace-pre-wrap mt-1" title={note}>
      {note}
    </p>
  );
}
