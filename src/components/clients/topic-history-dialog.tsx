"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { format } from "date-fns";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { getTopicStatus } from "@/lib/client-topics/constants";
import { diffLines, diffStats } from "@/lib/topic-revisions/diff";
import {
  REVISION_KINDS,
  REVISION_KIND_LABELS,
  revisionDisplayText,
  type RevisionKind,
} from "@/lib/topic-revisions/shared";

interface RevisionRow {
  id: string;
  kind: RevisionKind;
  version: number;
  content: string;
  status: string | null;
  note: string | null;
  createdAt: string;
  changedBy: { id: string; name: string | null; email: string } | null;
}

interface Props {
  clientId: string;
  topicId: string;
  topicName?: string;
  /** The element that opens the dialog, e.g. a button. */
  children: React.ReactNode;
}

const LINE_STYLES = {
  add: "bg-green-50 text-green-900",
  remove: "bg-red-50 text-red-900 line-through decoration-red-300",
  same: "text-muted-foreground",
} as const;

const LINE_MARKERS = { add: "+", remove: "-", same: " " } as const;

/** Read-only version history of a topic's script and details, with a line diff against the previous version. */
export function TopicHistoryDialog({ clientId, topicId, topicName, children }: Props) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<RevisionKind>("script");
  const [revisions, setRevisions] = useState<RevisionRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/clients/${clientId}/topics/${topicId}/revisions`);
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        setError(json.error || "Failed to load history");
        return;
      }
      setRevisions(json.data as RevisionRow[]);
    } catch {
      setError("Failed to load history");
    } finally {
      setLoading(false);
    }
  }, [clientId, topicId]);

  useEffect(() => {
    if (open) {
      setExpanded(new Set());
      load();
    }
  }, [open, load]);

  // Newest first, with the previous version of the same kind next to each entry
  const entries = useMemo(() => {
    const ofKind = revisions
      .filter((r) => r.kind === kind)
      .sort((a, b) => b.version - a.version);
    return ofKind.map((revision, index) => {
      const text = revisionDisplayText(revision.kind, revision.content);
      const previous = ofKind[index + 1];
      const lines = previous
        ? diffLines(revisionDisplayText(previous.kind, previous.content), text)
        : null;
      return { revision, text, lines, stats: lines ? diffStats(lines) : null };
    });
  }, [revisions, kind]);

  const toggle = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="sm:max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Version history</DialogTitle>
          <DialogDescription>
            {topicName ? `${topicName}: ` : ""}every saved change, newest first.
          </DialogDescription>
        </DialogHeader>

        <div className="flex gap-2">
          {REVISION_KINDS.map((k) => (
            <Button
              key={k}
              type="button"
              size="sm"
              variant={kind === k ? "default" : "outline"}
              onClick={() => setKind(k)}
            >
              {REVISION_KIND_LABELS[k]}
            </Button>
          ))}
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-10 text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
        ) : error ? (
          <p className="py-6 text-center text-sm text-red-600">{error}</p>
        ) : entries.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            No saved versions yet. History starts the next time this is edited.
          </p>
        ) : (
          <ol className="space-y-3">
            {entries.map(({ revision, text, lines, stats }, index) => {
              const isOpen = expanded.has(revision.id) || index === 0;
              return (
                <li key={revision.id} className="rounded-md border p-3 space-y-2">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                    <span className="font-semibold">v{revision.version}</span>
                    {index === 0 && (
                      <span className="rounded bg-blue-100 px-1.5 py-0.5 text-xs text-blue-800">
                        Current
                      </span>
                    )}
                    {revision.status && (
                      <span
                        className={`rounded px-1.5 py-0.5 text-xs ${getTopicStatus(revision.status).badge}`}
                      >
                        {getTopicStatus(revision.status).label}
                      </span>
                    )}
                    <span className="text-muted-foreground">
                      {revision.changedBy
                        ? revision.changedBy.name || revision.changedBy.email
                        : revision.note || "Unknown"}
                      {" · "}
                      {format(new Date(revision.createdAt), "d MMM yyyy, h:mm a")}
                    </span>
                    {stats && (
                      <span className="ml-auto text-xs">
                        <span className="text-green-700">+{stats.added}</span>{" "}
                        <span className="text-red-700">-{stats.removed}</span>
                      </span>
                    )}
                  </div>

                  {isOpen ? (
                    <pre className="max-h-72 overflow-auto rounded bg-muted/40 p-2 text-xs leading-5 whitespace-pre-wrap break-words">
                      {lines
                        ? lines.map((line, i) => (
                            <div key={i} className={LINE_STYLES[line.type]}>
                              <span className="select-none pr-2">{LINE_MARKERS[line.type]}</span>
                              {line.text || " "}
                            </div>
                          ))
                        : text || "(empty)"}
                    </pre>
                  ) : (
                    <Button
                      type="button"
                      variant="link"
                      size="sm"
                      className="h-auto p-0 text-xs"
                      onClick={() => toggle(revision.id)}
                    >
                      Show changes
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
