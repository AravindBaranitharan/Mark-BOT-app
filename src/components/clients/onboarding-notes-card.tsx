"use client";

import { useCallback, useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { toast } from "sonner";
import { Loader2, MessageSquareText, Pencil, Plus, Trash2 } from "lucide-react";
import { logger } from "@/lib/logger";
import { canPerformAction } from "@/lib/rbac/config";
import {
  MAX_ONBOARDING_NOTES,
  isValidYmd,
  type OnboardingNoteDto,
} from "@/lib/onboarding-notes/constants";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

interface OnboardingNotesCardProps {
  clientId: string;
  /** Extra gate from the page; the role check below always applies too. */
  canEdit?: boolean;
}

function formatDate(value: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return value;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).toLocaleDateString(
    "en-IN",
    { day: "numeric", month: "short", year: "numeric" },
  );
}

function todayYmd(): string {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mm}-${dd}`;
}

export function OnboardingNotesCard({ clientId, canEdit }: OnboardingNotesCardProps) {
  const { data: session } = useSession();
  const role = session?.user?.role;
  const allowedToEdit =
    !!role && canPerformAction(role, "UPDATE_CLIENT") && canEdit !== false;

  const [notes, setNotes] = useState<OnboardingNoteDto[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // null = dialog closed; { note: undefined } = adding; { note } = editing
  const [editing, setEditing] = useState<{ note?: OnboardingNoteDto } | null>(null);
  const [meetingDate, setMeetingDate] = useState("");
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<OnboardingNoteDto | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/clients/${clientId}/onboarding-notes`, { signal });
        const json = await res.json().catch(() => null);
        if (signal?.aborted) return;
        if (!res.ok || !json?.success) {
          setError(json?.error || "Failed to load the onboarding notes");
          return;
        }
        setNotes(json.data ?? []);
      } catch (err) {
        if ((err as Error)?.name === "AbortError") return;
        logger.error("Failed to load onboarding notes:", err);
        setError("Failed to load the onboarding notes");
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [clientId],
  );

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const openAdd = () => {
    setMeetingDate(todayYmd());
    setText("");
    setEditing({});
  };

  const openEdit = (note: OnboardingNoteDto) => {
    setMeetingDate(note.meetingDate);
    setText(note.notes);
    setEditing({ note });
  };

  const handleSave = async () => {
    if (!editing) return;
    if (!isValidYmd(meetingDate)) {
      toast.error("Pick the meeting date");
      return;
    }
    if (!text.trim()) {
      toast.error("Write the meeting notes");
      return;
    }
    setSaving(true);
    try {
      const existing = editing.note;
      const res = await fetch(
        existing
          ? `/api/clients/${clientId}/onboarding-notes/${existing.id}`
          : `/api/clients/${clientId}/onboarding-notes`,
        {
          method: existing ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ meetingDate, notes: text }),
        },
      );
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        toast.error(json?.error || "Failed to save the onboarding notes");
        return;
      }
      const saved = json.data as OnboardingNoteDto;
      setNotes((prev) => {
        const rest = (prev ?? []).filter((n) => n.id !== saved.id);
        return [...rest, saved].sort((a, b) =>
          a.meetingDate === b.meetingDate
            ? b.createdAt.localeCompare(a.createdAt)
            : b.meetingDate.localeCompare(a.meetingDate),
        );
      });
      toast.success(existing ? "Onboarding notes updated" : "Onboarding notes added");
      setEditing(null);
    } catch (err) {
      logger.error("Failed to save onboarding note:", err);
      toast.error("Failed to save the onboarding notes");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleting) return;
    setDeleteBusy(true);
    try {
      const res = await fetch(
        `/api/clients/${clientId}/onboarding-notes/${deleting.id}`,
        { method: "DELETE" },
      );
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        toast.error(json?.error || "Failed to delete the onboarding notes");
        return;
      }
      setNotes((prev) => (prev ?? []).filter((n) => n.id !== deleting.id));
      toast.success("Onboarding notes deleted");
      setDeleting(null);
    } catch (err) {
      logger.error("Failed to delete onboarding note:", err);
      toast.error("Failed to delete the onboarding notes");
    } finally {
      setDeleteBusy(false);
    }
  };

  return (
    <Card className="mb-8">
      <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
        <CardTitle className="flex items-center gap-2">
          <MessageSquareText className="h-5 w-5" />
          <span>Onboarding Meeting Notes</span>
        </CardTitle>
        {allowedToEdit && !loading && !error && (
          <Button variant="outline" size="sm" onClick={openAdd}>
            <Plus className="mr-2 h-4 w-4" />
            Add notes
          </Button>
        )}
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="space-y-3" aria-busy="true">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-3/4" />
          </div>
        ) : error ? (
          <div className="flex flex-col items-start gap-3">
            <p className="text-sm text-destructive">{error}</p>
            <Button variant="outline" size="sm" onClick={() => load()}>
              Try again
            </Button>
          </div>
        ) : !notes || notes.length === 0 ? (
          <div className="flex flex-col items-center gap-3 py-6 text-center">
            <p className="text-sm text-muted-foreground">
              No onboarding meeting has been recorded for this client yet.
            </p>
            {allowedToEdit && (
              <Button size="sm" onClick={openAdd}>
                Record onboarding meeting
              </Button>
            )}
          </div>
        ) : (
          <ul className="space-y-4">
            {notes.map((note) => (
              <li key={note.id} className="rounded-lg border p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold">{formatDate(note.meetingDate)}</p>
                    <p className="text-xs text-muted-foreground">
                      {note.createdBy?.name
                        ? `Recorded by ${note.createdBy.name}`
                        : "Recorded"}{" "}
                      on {new Date(note.createdAt).toLocaleDateString("en-IN")}
                      {note.updatedAt !== note.createdAt &&
                      note.updatedBy &&
                      note.updatedBy.id !== note.createdBy?.id
                        ? `, edited by ${note.updatedBy.name ?? "a teammate"}`
                        : ""}
                    </p>
                  </div>
                  {allowedToEdit && (
                    <div className="flex shrink-0 gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label="Edit onboarding notes"
                        onClick={() => openEdit(note)}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label="Delete onboarding notes"
                        onClick={() => setDeleting(note)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  )}
                </div>
                <p className="mt-3 max-h-60 overflow-y-auto whitespace-pre-wrap break-words text-sm">{note.notes}</p>
              </li>
            ))}
          </ul>
        )}
      </CardContent>

      {allowedToEdit && (
        <Dialog
          open={editing !== null}
          onOpenChange={(open) => {
            if (!open && !saving) setEditing(null);
          }}
        >
          <DialogContent className="sm:max-w-[560px]">
            <DialogHeader>
              <DialogTitle>
                {editing?.note ? "Edit onboarding notes" : "Record onboarding meeting"}
              </DialogTitle>
              <DialogDescription>
                When the onboarding call took place and what was discussed.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="onboarding-meeting-date">Meeting date</Label>
                <Input
                  id="onboarding-meeting-date"
                  type="date"
                  value={meetingDate}
                  onChange={(e) => setMeetingDate(e.target.value)}
                  disabled={saving}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="onboarding-notes">Notes</Label>
                <Textarea
                  id="onboarding-notes"
                  rows={10}
                  // A fixed box that scrolls: the default textarea grows with its content, so a
                  // long pasted text pushed the buttons out of the dialog
                  className="field-sizing-fixed h-60 resize-none overflow-y-auto"
                  maxLength={MAX_ONBOARDING_NOTES}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="Brand guidelines, goals, expectations, communication preferences, action items..."
                  disabled={saving}
                />
                <p className="text-right text-xs text-muted-foreground">
                  {text.length} / {MAX_ONBOARDING_NOTES}
                </p>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setEditing(null)} disabled={saving}>
                Cancel
              </Button>
              <Button onClick={handleSave} disabled={saving}>
                {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Save
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {allowedToEdit && (
        <AlertDialog
          open={deleting !== null}
          onOpenChange={(open) => {
            if (!open && !deleteBusy) setDeleting(null);
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete these onboarding notes?</AlertDialogTitle>
              <AlertDialogDescription>
                The notes from{" "}
                {deleting ? formatDate(deleting.meetingDate) : "this meeting"} will be
                removed for good.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={deleteBusy}>Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={(e) => {
                  e.preventDefault();
                  void handleDelete();
                }}
                disabled={deleteBusy}
              >
                {deleteBusy ? "Deleting..." : "Delete"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </Card>
  );
}
