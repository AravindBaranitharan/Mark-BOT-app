"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  ChevronLeft,
  ChevronRight,
  FileText,
  Pencil,
  Plus,
  Trash2,
  Upload,
} from "lucide-react";
import { logger } from "@/lib/logger";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  TOPIC_STATUSES,
  getTopicStatus,
} from "@/lib/client-topics/constants";
import { TopicFormDialog, type ClientTopicRow } from "./topic-form-dialog";
import { TopicImportDialog } from "./topic-import-dialog";
import { ScriptWriterSelect } from "./script-writer-select";
import { useClientTeamMembers } from "./use-client-team-members";

const toMonthKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

const shiftMonth = (key: string, delta: number) => {
  const [y, m] = key.split("-").map(Number);
  return toMonthKey(new Date(y, m - 1 + delta, 1));
};

const monthLabel = (key: string) => {
  const [y, m] = key.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });
};

/** Three dots for script / shoot / reels; filled once that step has something in it. */
function FlowProgress({ topic }: { topic: ClientTopicRow }) {
  const steps = [
    { label: "Script", done: !!topic.hasScript },
    { label: "Shoot", done: !!topic.shootId },
    { label: "Reels", done: (topic.reelCount ?? 0) > 0 },
  ];
  const doneCount = steps.filter((s) => s.done).length;
  return (
    <div
      className="flex items-center gap-1.5"
      title={steps.map((s) => `${s.label}: ${s.done ? "done" : "pending"}`).join(" · ")}
    >
      {steps.map((s) => (
        <span
          key={s.label}
          className={`h-2 w-6 rounded-full transition-colors duration-200 ${s.done ? "bg-primary" : "bg-muted"}`}
        />
      ))}
      <span className="sr-only">{doneCount} of 3 steps started</span>
    </div>
  );
}

export function ClientTopicsSection({
  clientId,
  canManage,
}: {
  clientId: string;
  canManage: boolean;
}) {
  const [month, setMonth] = useState(() => toMonthKey(new Date()));
  const [topics, setTopics] = useState<ClientTopicRow[]>([]);
  const [types, setTypes] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ClientTopicRow | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const requestId = useRef(0);
  const router = useRouter();
  const team = useClientTeamMembers(clientId);
  const topicHref = (topic: ClientTopicRow) => `/clients/${clientId}/topics/${topic.id}`;

  const loadTopics = useCallback(async () => {
    const id = ++requestId.current;
    setLoading(true);
    setError(false);
    try {
      const res = await fetch(`/api/clients/${clientId}/topics?month=${month}`);
      const json = await res.json();
      if (id !== requestId.current) return; // a newer month was requested
      if (!res.ok || !json.success) throw new Error(json.error);
      setTopics(json.data.topics);
      setTypes(json.data.types);
    } catch (err) {
      if (id !== requestId.current) return;
      logger.error("Failed to load client topics:", err);
      setError(true);
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [clientId, month]);

  useEffect(() => {
    loadTopics();
  }, [loadTopics]);

  const handleWriterChange = async (topic: ClientTopicRow, writerId: string | null) => {
    const previous = topic.scriptWriter ?? null;
    const next = writerId ? (team.members.find((m) => m.id === writerId) ?? null) : null;
    setTopics((prev) => prev.map((t) => (t.id === topic.id ? { ...t, scriptWriter: next } : t)));
    try {
      const res = await fetch(`/api/clients/${clientId}/topics/${topic.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scriptWriterId: writerId }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) throw new Error(json.error);
    } catch (err) {
      setTopics((prev) =>
        prev.map((t) => (t.id === topic.id ? { ...t, scriptWriter: previous } : t)),
      );
      toast.error(
        err instanceof Error && err.message ? err.message : "Failed to assign script writer",
      );
    }
  };

  const handleStatusChange = async (topic: ClientTopicRow, status: string) => {
    const previous = topic.status;
    setTopics((prev) => prev.map((t) => (t.id === topic.id ? { ...t, status } : t)));
    try {
      const res = await fetch(`/api/clients/${clientId}/topics/${topic.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) throw new Error(json.error);
    } catch (err) {
      setTopics((prev) =>
        prev.map((t) => (t.id === topic.id ? { ...t, status: previous } : t)),
      );
      toast.error(err instanceof Error && err.message ? err.message : "Failed to update status");
    }
  };

  const handleDelete = async (topic: ClientTopicRow) => {
    if (!confirm(`Delete topic "${topic.name}"?`)) return;
    try {
      const res = await fetch(`/api/clients/${clientId}/topics/${topic.id}`, {
        method: "DELETE",
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) throw new Error(json.error);
      setTopics((prev) => prev.filter((t) => t.id !== topic.id));
      toast.success("Topic deleted");
    } catch (err) {
      toast.error(err instanceof Error && err.message ? err.message : "Failed to delete topic");
    }
  };

  const openCreate = () => {
    setEditing(null);
    setFormOpen(true);
  };

  const openEdit = (topic: ClientTopicRow) => {
    setEditing(topic);
    setFormOpen(true);
  };

  const counts = TOPIC_STATUSES.map((s) => ({
    ...s,
    count: topics.filter((t) => t.status === s.value).length,
  })).filter((s) => s.count > 0);

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle className="flex items-center space-x-2">
            <FileText className="h-5 w-5" />
            <span>Topics</span>
          </CardTitle>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center space-x-2">
              <Button
                variant="outline"
                size="sm"
                aria-label="Previous month"
                onClick={() => setMonth((m) => shiftMonth(m, -1))}
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <span className="text-sm font-medium min-w-[130px] text-center">
                {monthLabel(month)}
              </span>
              <Button
                variant="outline"
                size="sm"
                aria-label="Next month"
                onClick={() => setMonth((m) => shiftMonth(m, 1))}
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>

            {canManage && (
              <>
                <Button variant="outline" size="sm" onClick={() => setImportOpen(true)}>
                  <Upload className="h-4 w-4 mr-1" />
                  Upload Excel
                </Button>
                <Button size="sm" onClick={openCreate}>
                  <Plus className="h-4 w-4 mr-1" />
                  Add topic
                </Button>
              </>
            )}
          </div>
        </div>

        {counts.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-2">
            {counts.map((s) => (
              <Badge key={s.value} variant="secondary" className={s.badge}>
                {s.label}: {s.count}
              </Badge>
            ))}
          </div>
        )}
      </CardHeader>

      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Topic</TableHead>
              <TableHead>Description</TableHead>
              <TableHead>Type</TableHead>
              <TableHead className="w-[200px]">Script writer</TableHead>
              <TableHead>Progress</TableHead>
              <TableHead className="w-[190px]">Status</TableHead>
              {canManage && <TableHead className="w-[90px]" />}
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={7} className="py-6 text-center text-muted-foreground">
                  Loading topics…
                </TableCell>
              </TableRow>
            ) : error ? (
              <TableRow>
                <TableCell colSpan={7} className="py-6 text-center text-muted-foreground">
                  Couldn&apos;t load topics.{" "}
                  <button className="underline" onClick={loadTopics}>
                    Retry
                  </button>
                </TableCell>
              </TableRow>
            ) : topics.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="py-8 text-center text-muted-foreground">
                  No topics for {monthLabel(month)} yet.
                  {canManage && " Add one or upload an Excel sheet."}
                </TableCell>
              </TableRow>
            ) : (
              topics.map((topic) => {
                const status = getTopicStatus(topic.status);
                return (
                  <TableRow
                    key={topic.id}
                    className="cursor-pointer"
                    onClick={() => router.push(topicHref(topic))}
                  >
                    <TableCell className="font-medium align-top whitespace-normal">
                      <Link
                        href={topicHref(topic)}
                        className="hover:underline underline-offset-4"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {topic.name}
                      </Link>
                    </TableCell>
                    <TableCell className="align-top whitespace-normal max-w-md text-muted-foreground">
                      {topic.description || "—"}
                    </TableCell>
                    <TableCell className="align-top">
                      {topic.type ? <Badge variant="outline">{topic.type}</Badge> : "—"}
                    </TableCell>
                    <TableCell className="align-top" onClick={(e) => e.stopPropagation()}>
                      {canManage ? (
                        <ScriptWriterSelect
                          members={team.members}
                          hasTeam={team.hasTeam}
                          loading={team.loading}
                          value={topic.scriptWriter ?? null}
                          onChange={(id) => handleWriterChange(topic, id)}
                          className="w-[180px]"
                        />
                      ) : (
                        <span className="text-sm text-muted-foreground">
                          {topic.scriptWriter
                            ? topic.scriptWriter.name || topic.scriptWriter.email
                            : "—"}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="align-top">
                      <FlowProgress topic={topic} />
                    </TableCell>
                    <TableCell className="align-top" onClick={(e) => e.stopPropagation()}>
                      {canManage ? (
                        <Select
                          value={topic.status}
                          onValueChange={(v) => handleStatusChange(topic, v)}
                        >
                          <SelectTrigger size="sm" className={`w-[170px] border-0 ${status.badge}`}>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {TOPIC_STATUSES.map((s) => (
                              <SelectItem key={s.value} value={s.value}>
                                {s.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      ) : (
                        <Badge variant="secondary" className={status.badge}>
                          {status.label}
                        </Badge>
                      )}
                    </TableCell>
                    {canManage && (
                      <TableCell className="align-top" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-end">
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Edit ${topic.name}`}
                            onClick={() => openEdit(topic)}
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Delete ${topic.name}`}
                            onClick={() => handleDelete(topic)}
                          >
                            <Trash2 className="h-4 w-4 text-red-600" />
                          </Button>
                        </div>
                      </TableCell>
                    )}
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </CardContent>

      {canManage && (
        <>
          <TopicFormDialog
            open={formOpen}
            onOpenChange={setFormOpen}
            clientId={clientId}
            month={month}
            types={types}
            topic={editing}
            onSaved={loadTopics}
          />
          <TopicImportDialog
            open={importOpen}
            onOpenChange={setImportOpen}
            clientId={clientId}
            month={month}
            monthLabel={monthLabel(month)}
            onImported={loadTopics}
          />
        </>
      )}
    </Card>
  );
}
