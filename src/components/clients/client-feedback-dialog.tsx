"use client";

import { useCallback, useEffect, useState } from "react";
import { format } from "date-fns";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  FEEDBACK_CHANNELS,
  FEEDBACK_RESPONSES,
  FEEDBACK_SUBJECT_LABELS,
  getFeedbackChannelLabel,
  getFeedbackResponse,
  type ClientFeedbackRow,
  type FeedbackChannel,
  type FeedbackResponse,
  type FeedbackSubjectType,
} from "@/lib/client-feedback/constants";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  clientId: string;
  subjectType: FeedbackSubjectType;
  subjectId: string;
  /** Shown in the title, e.g. the topic name. */
  subjectLabel: string;
}

const NO_CHANNEL = "__none__";

/** Value for <input type="datetime-local"> in the user's own timezone */
function toLocalInput(date: Date): string {
  return format(date, "yyyy-MM-dd'T'HH:mm");
}

function personName(person: { name: string | null; email: string } | null): string {
  return person ? person.name || person.email : "Unknown";
}

/**
 * Timeline of what was shared with the client for one topic / script / reel, and how they
 * answered. Clients don't use the platform, so staff log both steps here.
 */
export function ClientFeedbackDialog({
  open,
  onOpenChange,
  clientId,
  subjectType,
  subjectId,
  subjectLabel,
}: Props) {
  const [entries, setEntries] = useState<ClientFeedbackRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // "Shared with client" form
  const [sharedAt, setSharedAt] = useState(() => toLocalInput(new Date()));
  const [channel, setChannel] = useState<string>(NO_CHANNEL);
  const [sharing, setSharing] = useState(false);

  // "Client responded" form, for one entry at a time
  const [respondingId, setRespondingId] = useState<string | null>(null);
  const [response, setResponse] = useState<FeedbackResponse>("approved");
  const [respondedAt, setRespondedAt] = useState(() => toLocalInput(new Date()));
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  const base = `/api/clients/${clientId}/feedback`;

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `${base}?subjectType=${subjectType}&subjectId=${encodeURIComponent(subjectId)}`,
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        setError(json.error || "Failed to load feedback");
        return;
      }
      setEntries(json.data as ClientFeedbackRow[]);
    } catch {
      setError("Failed to load feedback");
    } finally {
      setLoading(false);
    }
  }, [base, subjectType, subjectId]);

  useEffect(() => {
    if (!open) return;
    setSharedAt(toLocalInput(new Date()));
    setChannel(NO_CHANNEL);
    setRespondingId(null);
    load();
  }, [open, load]);

  const handleShare = async (e: React.FormEvent) => {
    e.preventDefault();
    const when = new Date(sharedAt);
    if (Number.isNaN(when.getTime())) {
      toast.error("Choose when it was shared");
      return;
    }
    setSharing(true);
    try {
      const res = await fetch(base, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subjectType,
          subjectId,
          sharedAt: when.toISOString(),
          channel: channel === NO_CHANNEL ? null : (channel as FeedbackChannel),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        toast.error(json.error || "Failed to log");
        return;
      }
      toast.success("Logged as shared with the client");
      setSharedAt(toLocalInput(new Date()));
      setChannel(NO_CHANNEL);
      await load();
    } catch {
      toast.error("Failed to log");
    } finally {
      setSharing(false);
    }
  };

  const startResponding = (entry: ClientFeedbackRow) => {
    setRespondingId(entry.id);
    setResponse(entry.response === "pending" ? "approved" : entry.response);
    setRespondedAt(toLocalInput(entry.respondedAt ? new Date(entry.respondedAt) : new Date()));
    setNotes(entry.notes ?? "");
  };

  const handleRespond = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!respondingId) return;
    if (response === "changes_requested" && !notes.trim()) {
      toast.error("Write down what the client wants changed");
      return;
    }
    const when = new Date(respondedAt);
    if (Number.isNaN(when.getTime())) {
      toast.error("Choose when the client responded");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`${base}/${respondingId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          response,
          respondedAt: when.toISOString(),
          notes: notes.trim() || null,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        toast.error(json.error || "Failed to save response");
        return;
      }
      toast.success("Client response recorded");
      setRespondingId(null);
      await load();
    } catch {
      toast.error("Failed to save response");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Client feedback</DialogTitle>
          <DialogDescription>
            {FEEDBACK_SUBJECT_LABELS[subjectType]}: {subjectLabel}. Log when it was shared with the
            client and what they said.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleShare} className="space-y-3 rounded-md border p-3">
          <p className="text-sm font-medium">Shared with client</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="feedback-shared-at">When</Label>
              <Input
                id="feedback-shared-at"
                type="datetime-local"
                value={sharedAt}
                onChange={(e) => setSharedAt(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>How</Label>
              <Select value={channel} onValueChange={setChannel}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_CHANNEL}>Not specified</SelectItem>
                  {FEEDBACK_CHANNELS.map((c) => (
                    <SelectItem key={c.value} value={c.value}>
                      {c.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <Button type="submit" size="sm" disabled={sharing}>
            {sharing ? "Saving..." : "Log as shared"}
          </Button>
        </form>

        {loading ? (
          <div className="flex items-center justify-center py-8 text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
        ) : error ? (
          <p className="py-4 text-center text-sm text-red-600">{error}</p>
        ) : entries.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">
            Nothing logged yet for this {FEEDBACK_SUBJECT_LABELS[subjectType].toLowerCase()}.
          </p>
        ) : (
          <ol className="space-y-3">
            {entries.map((entry) => {
              const status = getFeedbackResponse(entry.response);
              return (
                <li key={entry.id} className="space-y-2 rounded-md border p-3">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                    <span className={`rounded px-1.5 py-0.5 text-xs ${status.badge}`}>
                      {status.label}
                    </span>
                    <span className="text-muted-foreground">
                      Shared{" "}
                      {entry.sharedAt ? format(new Date(entry.sharedAt), "d MMM yyyy, h:mm a") : ""}
                      {entry.channel ? ` via ${getFeedbackChannelLabel(entry.channel)}` : ""}
                      {entry.sharedBy ? ` by ${personName(entry.sharedBy)}` : ""}
                    </span>
                  </div>

                  {entry.respondedAt && (
                    <p className="text-xs text-muted-foreground">
                      Client responded {format(new Date(entry.respondedAt), "d MMM yyyy, h:mm a")}
                      {entry.recordedBy ? ` (recorded by ${personName(entry.recordedBy)})` : ""}
                    </p>
                  )}
                  {entry.notes && <p className="whitespace-pre-wrap text-sm">{entry.notes}</p>}

                  {respondingId === entry.id ? (
                    <form onSubmit={handleRespond} className="space-y-3 border-t pt-3">
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="space-y-1.5">
                          <Label>Client said</Label>
                          <Select
                            value={response}
                            onValueChange={(v) => setResponse(v as FeedbackResponse)}
                          >
                            <SelectTrigger className="w-full">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {FEEDBACK_RESPONSES.map((r) => (
                                <SelectItem key={r.value} value={r.value}>
                                  {r.label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor={`feedback-responded-${entry.id}`}>When</Label>
                          <Input
                            id={`feedback-responded-${entry.id}`}
                            type="datetime-local"
                            value={respondedAt}
                            onChange={(e) => setRespondedAt(e.target.value)}
                            disabled={response === "pending"}
                          />
                        </div>
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor={`feedback-notes-${entry.id}`}>
                          Notes{response === "changes_requested" ? " (required)" : ""}
                        </Label>
                        <Textarea
                          id={`feedback-notes-${entry.id}`}
                          value={notes}
                          onChange={(e) => setNotes(e.target.value)}
                          placeholder="What the client said or wants changed"
                          rows={3}
                        />
                      </div>
                      <div className="flex gap-2">
                        <Button type="submit" size="sm" disabled={saving}>
                          {saving ? "Saving..." : "Save response"}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setRespondingId(null)}
                        >
                          Cancel
                        </Button>
                      </div>
                    </form>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => startResponding(entry)}
                    >
                      {entry.response === "pending" ? "Client responded" : "Update response"}
                    </Button>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </DialogContent>
    </Dialog>
  );
}
