"use client";

import { useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, MessageSquareWarning } from "lucide-react";

export type ApprovalEntity = "reel" | "topic" | "script";

export interface ApprovalState {
  clientApprovalStatus: string | null;
  clientApprovalNote: string | null;
  clientApprovedAt?: string | Date | null;
}

interface ApprovalActionsProps {
  entityType: ApprovalEntity;
  id: string;
  state: ApprovalState;
  onDecided: (next: ApprovalState) => void;
}

export function ApprovalBadge({ status }: { status: string | null }) {
  if (status === "approved") {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium px-2 py-1 rounded-full bg-[#9FE870] text-[#163300]">
        <CheckCircle2 className="w-3 h-3" /> Approved
      </span>
    );
  }
  if (status === "changes_requested") {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium px-2 py-1 rounded-full bg-amber-100 text-amber-700">
        <MessageSquareWarning className="w-3 h-3" /> Changes requested
      </span>
    );
  }
  return (
    <span className="text-xs font-medium px-2 py-1 rounded-full bg-gray-100 text-gray-600">
      Awaiting your review
    </span>
  );
}

/** Approve / request-changes controls shared by the approvals page and reel detail. */
export function ApprovalActions({
  entityType,
  id,
  state,
  onDecided,
}: ApprovalActionsProps) {
  const [submitting, setSubmitting] = useState(false);
  const [showNote, setShowNote] = useState(false);
  const [note, setNote] = useState("");

  const submit = async (decision: "approved" | "changes_requested") => {
    if (decision === "changes_requested" && !note.trim()) {
      toast.error("Please describe the changes you would like");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/client-portal/approvals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entityType,
          id,
          decision,
          note: decision === "changes_requested" ? note : undefined,
        }),
      });
      const result = await res.json();
      if (!res.ok) {
        toast.error(result.error || "Could not save your decision");
        return;
      }
      toast.success(
        decision === "approved" ? "Approved" : "Change request sent to the team",
      );
      onDecided({
        clientApprovalStatus: result.clientApprovalStatus,
        clientApprovalNote: result.clientApprovalNote,
        clientApprovedAt: result.clientApprovedAt,
      });
      setShowNote(false);
      setNote("");
    } catch {
      toast.error("Could not save your decision");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <ApprovalBadge status={state.clientApprovalStatus} />
        {state.clientApprovalStatus !== "approved" && (
          <button
            disabled={submitting}
            onClick={() => submit("approved")}
            className="text-sm font-semibold px-4 py-1.5 rounded-full bg-[#9FE870] text-[#163300] hover:bg-[#8DD860] disabled:opacity-50 transition-colors"
          >
            Approve
          </button>
        )}
        <button
          disabled={submitting}
          onClick={() => setShowNote((v) => !v)}
          className="text-sm font-semibold px-4 py-1.5 rounded-full border border-[rgba(14,15,12,0.15)] text-[#0E0F0C] hover:bg-gray-50 disabled:opacity-50 transition-colors"
        >
          Request changes
        </button>
      </div>

      {state.clientApprovalStatus === "changes_requested" &&
        state.clientApprovalNote && (
          <p className="text-sm text-[#6A6C6A] bg-amber-50 rounded-xl px-3 py-2">
            Your note: {state.clientApprovalNote}
          </p>
        )}

      {showNote && (
        <div className="space-y-2">
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={3}
            placeholder="What would you like changed?"
            className="w-full text-sm rounded-xl border border-[rgba(14,15,12,0.15)] p-3 focus:outline-none focus:ring-2 focus:ring-[#9FE870]"
          />
          <button
            disabled={submitting}
            onClick={() => submit("changes_requested")}
            className="text-sm font-semibold px-4 py-1.5 rounded-full bg-[#163300] text-white hover:bg-[#0E2200] disabled:opacity-50 transition-colors"
          >
            Send request
          </button>
        </div>
      )}
    </div>
  );
}
