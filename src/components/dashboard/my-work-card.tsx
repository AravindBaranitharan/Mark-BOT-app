"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { format } from "date-fns";
import { toast } from "sonner";
import { Check, ChevronRight, ClipboardList, FileText, Film, KanbanSquare } from "lucide-react";
import { logger } from "@/lib/logger";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { PRIORITY_META } from "@/components/tasks/priority";
import { formatMonthKey, getTopicStatus } from "@/lib/client-topics/constants";
import { PipelineWaiting } from "@/components/dashboard/pipeline-waiting";

const monthLabel = (key: string) => formatMonthKey(key, "short");
import {
  myWorkTopicHref,
  type MyWork,
  type MyWorkReel,
  type MyWorkTask,
  type MyWorkTopic,
} from "@/lib/my-work/types";

const PREVIEW_COUNT = 5;

const monthKeyOf = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

/** Due-date text and tone for a board card. */
function dueInfo(iso: string | null): { label: string; overdue: boolean } | null {
  if (!iso) return null;
  const due = new Date(iso);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const dueDay = new Date(due.getFullYear(), due.getMonth(), due.getDate());
  const diffDays = Math.round((dueDay.getTime() - today.getTime()) / 86_400_000);
  if (diffDays < 0) return { label: `Overdue · ${format(due, "MMM d")}`, overdue: true };
  if (diffDays === 0) return { label: "Due today", overdue: false };
  if (diffDays === 1) return { label: "Due tomorrow", overdue: false };
  return { label: `Due ${format(due, "MMM d")}`, overdue: false };
}

function SectionHeader({
  icon: Icon,
  title,
  count,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  count: number;
}) {
  return (
    <div className="flex items-center gap-2 text-sm font-semibold">
      <Icon className="h-4 w-4 text-muted-foreground" />
      {title}
      <Badge variant="secondary">{count}</Badge>
    </div>
  );
}

function TopicRow({ topic, currentMonth }: { topic: MyWorkTopic; currentMonth: string }) {
  const scriptStatus = getTopicStatus(topic.scriptStatus);
  const overdue = topic.month < currentMonth;
  return (
    <Link
      href={myWorkTopicHref(topic.client.id, topic.id)}
      className="group flex items-center gap-3 rounded-lg border bg-card p-3 transition-colors hover:border-primary/40 hover:bg-primary/5 animate-in fade-in-0 slide-in-from-bottom-1 duration-200"
    >
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{topic.name}</p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          <span className="truncate">{topic.client.name}</span>
          <span aria-hidden>·</span>
          <span className={cn(overdue && "font-medium text-red-600")}>
            {overdue ? `${monthLabel(topic.month)} · Overdue` : monthLabel(topic.month)}
          </span>
        </p>
      </div>
      <Badge variant="secondary" className={scriptStatus.badge}>
        {topic.hasScript ? scriptStatus.label : "Not started"}
      </Badge>
      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
    </Link>
  );
}

const REEL_STATUS_LABEL: Record<string, string> = {
  not_started: "Not started",
  in_editing: "In editing",
  in_qc: "In QC",
};

function ReelRow({ reel }: { reel: MyWorkReel }) {
  const body = (
    <>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{reel.name}</p>
        <p className="mt-0.5 truncate text-xs text-muted-foreground">{reel.client.name}</p>
      </div>
      <Badge variant="secondary">{REEL_STATUS_LABEL[reel.videoStatus] ?? reel.videoStatus}</Badge>
    </>
  );
  const className =
    "group flex items-center gap-3 rounded-lg border bg-card p-3 animate-in fade-in-0 slide-in-from-bottom-1 duration-200";
  // A reel made for a monthly topic opens in that topic's flow; others have no page to open
  return reel.clientTopicId ? (
    <Link
      href={myWorkTopicHref(reel.client.id, reel.clientTopicId)}
      className={cn(className, "transition-colors hover:border-primary/40 hover:bg-primary/5")}
    >
      {body}
      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
    </Link>
  ) : (
    <div className={className}>{body}</div>
  );
}

function OpenTopicRow({
  topic,
  currentMonth,
  claiming,
  onClaim,
}: {
  topic: MyWorkTopic;
  currentMonth: string;
  claiming: boolean;
  onClaim: (topic: MyWorkTopic) => void;
}) {
  const overdue = topic.month < currentMonth;
  return (
    <div className="flex items-center gap-3 rounded-lg border bg-card p-3 animate-in fade-in-0 slide-in-from-bottom-1 duration-200">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{topic.name}</p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          <span className="truncate">{topic.client.name}</span>
          <span aria-hidden>·</span>
          <span className={cn(overdue && "font-medium text-red-600")}>
            {overdue ? `${monthLabel(topic.month)} · Overdue` : monthLabel(topic.month)}
          </span>
        </p>
      </div>
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="shrink-0"
        disabled={claiming}
        aria-label={`Claim "${topic.name}"`}
        onClick={() => onClaim(topic)}
      >
        {claiming ? "Claiming..." : "Claim"}
      </Button>
    </div>
  );
}

function TaskRow({
  task,
  finishing,
  onFinish,
}: {
  task: MyWorkTask;
  finishing: boolean;
  onFinish: (task: MyWorkTask) => void;
}) {
  const priority = PRIORITY_META[task.priority];
  const PriorityIcon = priority.Icon;
  const due = dueInfo(task.dueDate);
  return (
    <div className="flex items-center gap-3 rounded-lg border bg-card p-3 animate-in fade-in-0 slide-in-from-bottom-1 duration-200">
      {task.doneColumnId ? (
        <Button
          type="button"
          size="icon-sm"
          variant="outline"
          className="shrink-0 rounded-full"
          aria-label={`Mark "${task.title}" done`}
          title="Mark done"
          disabled={finishing}
          onClick={() => onFinish(task)}
        >
          <Check className="h-4 w-4" />
        </Button>
      ) : null}
      <Link
        href={`/tasks?client=${task.client.id}`}
        className="group min-w-0 flex-1 rounded focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        <p className="truncate text-sm font-medium group-hover:underline underline-offset-2">
          {task.title}
        </p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          <span className="truncate">{task.client.name}</span>
          <span aria-hidden>·</span>
          <span>{task.column.name}</span>
          {due && (
            <>
              <span aria-hidden>·</span>
              <span className={cn(due.overdue && "font-medium text-red-600")}>{due.label}</span>
            </>
          )}
        </p>
      </Link>
      <span
        className={cn("inline-flex shrink-0 items-center gap-1 text-xs font-medium", priority.text)}
        title={`${priority.label} priority`}
      >
        <PriorityIcon className="h-3.5 w-3.5" aria-hidden />
        {priority.label}
      </span>
    </div>
  );
}

/**
 * "My Work" on a staff member's dashboard: open Tasks-board cards assigned to
 * them and topics they are the script writer for. Both come from /api/my-work.
 */
export function MyWorkCard() {
  const [work, setWork] = useState<MyWork | null>(null);
  const [error, setError] = useState(false);
  const [showAllTopics, setShowAllTopics] = useState(false);
  const [showAllTasks, setShowAllTasks] = useState(false);
  const [showAllOpenTopics, setShowAllOpenTopics] = useState(false);
  const [showAllReels, setShowAllReels] = useState(false);
  const [finishingId, setFinishingId] = useState<string | null>(null);
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const fetching = useRef(false);

  const load = useCallback(async () => {
    if (fetching.current) return;
    fetching.current = true;
    try {
      const res = await fetch("/api/my-work", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error);
      setWork(json.data);
      setError(false);
    } catch (err) {
      logger.error("Failed to load my work:", err);
      setError(true);
    } finally {
      fetching.current = false;
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Work changes elsewhere (board, topic page): refresh when the tab is shown again
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") load();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [load]);

  const finishTask = async (task: MyWorkTask) => {
    if (!task.doneColumnId || finishingId) return;
    setFinishingId(task.id);
    try {
      const res = await fetch(`/api/board/${task.client.id}/tasks/${task.id}/move`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ columnId: task.doneColumnId, index: 0 }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.success === false) throw new Error(json.error);
      setWork((prev) => prev && { ...prev, tasks: prev.tasks.filter((t) => t.id !== task.id) });
      toast.success("Task marked done");
    } catch (err) {
      toast.error(err instanceof Error && err.message ? err.message : "Couldn't update the task");
    } finally {
      setFinishingId(null);
    }
  };

  // Take a topic from the shared script queue; it then shows under "Scripts to write"
  const claimTopic = async (topic: MyWorkTopic) => {
    if (claimingId) return;
    setClaimingId(topic.id);
    try {
      const res = await fetch(`/api/clients/${topic.client.id}/topics/${topic.id}/claim`, {
        method: "POST",
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.success === false) throw new Error(json.error);
      toast.success("Topic claimed");
    } catch (err) {
      toast.error(err instanceof Error && err.message ? err.message : "Couldn't claim the topic");
    } finally {
      setClaimingId(null);
      // Refresh either way: on a lost race the topic should drop out of the queue
      load();
    }
  };

  const currentMonth = monthKeyOf(new Date());
  const topics = work?.scriptTopics ?? [];
  const openTopics = work?.openScriptTopics ?? [];
  const tasks = work?.tasks ?? [];
  const editingReels = work?.editingReels ?? [];
  const total = topics.length + tasks.length + editingReels.length;
  const visibleTopics = showAllTopics ? topics : topics.slice(0, PREVIEW_COUNT);
  const visibleOpenTopics = showAllOpenTopics ? openTopics : openTopics.slice(0, PREVIEW_COUNT);
  const visibleTasks = showAllTasks ? tasks : tasks.slice(0, PREVIEW_COUNT);
  const visibleReels = showAllReels ? editingReels : editingReels.slice(0, PREVIEW_COUNT);

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <CardTitle className="flex items-center gap-2 text-lg font-semibold">
            <ClipboardList className="h-5 w-5 text-primary" />
            My Work
          </CardTitle>
          {total > 0 && <Badge variant="secondary">{total}</Badge>}
        </div>
        <CardDescription className="mt-1">
          Board tasks assigned to you, scripts waiting on you and reels to edit
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-6">
        <PipelineWaiting />
        {!work && !error ? (
          <div className="space-y-3" aria-busy="true">
            {[1, 2, 3].map((i) => (
              <div key={i} className="flex items-center gap-3 rounded-lg border p-3">
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-3/4" />
                  <Skeleton className="h-3 w-1/2" />
                </div>
                <Skeleton className="h-5 w-16" />
              </div>
            ))}
          </div>
        ) : error && !work ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            Couldn&apos;t load your work.{" "}
            <button className="underline" onClick={load}>
              Retry
            </button>
          </p>
        ) : total === 0 && openTopics.length === 0 ? (
          <div className="flex flex-col items-center py-8 text-center">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-muted">
              <Check className="h-6 w-6 text-muted-foreground" />
            </div>
            <h3 className="mb-1 text-sm font-semibold">You&apos;re all caught up</h3>
            <p className="mb-4 text-xs text-muted-foreground">
              Tasks assigned to you on the board and topics you write scripts for show up here.
            </p>
            <Button asChild variant="outline" size="sm">
              <Link href="/tasks">Open the Tasks board</Link>
            </Button>
          </div>
        ) : (
          <>
            {topics.length > 0 && (
              <section className="space-y-2" aria-label="Scripts to write">
                <SectionHeader icon={FileText} title="Scripts to write" count={topics.length} />
                <div className="space-y-2">
                  {visibleTopics.map((topic) => (
                    <TopicRow key={topic.id} topic={topic} currentMonth={currentMonth} />
                  ))}
                </div>
                {topics.length > PREVIEW_COUNT && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="w-full"
                    onClick={() => setShowAllTopics((v) => !v)}
                  >
                    {showAllTopics ? "Show fewer" : `Show all ${topics.length} scripts`}
                  </Button>
                )}
              </section>
            )}

            {editingReels.length > 0 && (
              <section className="space-y-2" aria-label="Reels to edit">
                <SectionHeader icon={Film} title="Reels to edit" count={editingReels.length} />
                <div className="space-y-2">
                  {visibleReels.map((reel) => (
                    <ReelRow key={reel.id} reel={reel} />
                  ))}
                </div>
                {editingReels.length > PREVIEW_COUNT && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="w-full"
                    onClick={() => setShowAllReels((v) => !v)}
                  >
                    {showAllReels ? "Show fewer" : `Show all ${editingReels.length} reels`}
                  </Button>
                )}
              </section>
            )}

            {openTopics.length > 0 && (
              <section className="space-y-2" aria-label="Open script topics">
                <SectionHeader icon={FileText} title="Open script topics" count={openTopics.length} />
                <div className="space-y-2">
                  {visibleOpenTopics.map((topic) => (
                    <OpenTopicRow
                      key={topic.id}
                      topic={topic}
                      currentMonth={currentMonth}
                      claiming={claimingId === topic.id}
                      onClaim={claimTopic}
                    />
                  ))}
                </div>
                {openTopics.length > PREVIEW_COUNT && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="w-full"
                    onClick={() => setShowAllOpenTopics((v) => !v)}
                  >
                    {showAllOpenTopics ? "Show fewer" : `Show all ${openTopics.length} open topics`}
                  </Button>
                )}
              </section>
            )}

            {tasks.length > 0 && (
              <section className="space-y-2" aria-label="Board tasks">
                <SectionHeader icon={KanbanSquare} title="Board tasks" count={tasks.length} />
                <div className="space-y-2">
                  {visibleTasks.map((task) => (
                    <TaskRow
                      key={task.id}
                      task={task}
                      finishing={finishingId === task.id}
                      onFinish={finishTask}
                    />
                  ))}
                </div>
                {tasks.length > PREVIEW_COUNT && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="w-full"
                    onClick={() => setShowAllTasks((v) => !v)}
                  >
                    {showAllTasks ? "Show fewer" : `Show all ${tasks.length} tasks`}
                  </Button>
                )}
              </section>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
