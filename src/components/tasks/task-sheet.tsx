"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { format, formatDistanceToNow } from "date-fns";
import { AlertCircle, Check, Loader2, Trash2 } from "lucide-react";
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
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import type { BoardUser } from "@/lib/board/types";
import type { UiBoard, UiTask } from "./board-types";
import type { MentionDoc } from "./mention-text";
import { PanelResizeHandle } from "./panel-resize-handle";
import { TaskComments } from "./task-comments";
import { TaskDescription } from "./task-description";
import { ReelsField, mergeReelOptions } from "./reels-field";
import { TopicsField, mergeTopicOptions } from "./topics-field";
import { ShootsField } from "./shoots-field";
import { mergeShootOptions } from "./shoot-utils";
import {
  AssigneeField,
  DueDateField,
  FieldRow,
  PriorityField,
  StatusField,
} from "./task-fields";
import type { BoardActions, TaskPatch } from "./use-board";
import { useResizablePanel } from "./use-resizable-panel";

type SaveState = "idle" | "saving" | "saved" | "error";

interface TaskSheetProps {
  task: UiTask | null;
  board: UiBoard;
  me: BoardUser | null;
  actions: BoardActions;
  onClose: () => void;
}

/**
 * Quick edit panel. Everything auto-saves: text fields on blur (and when the
 * panel closes), selects and the date immediately.
 */
export function TaskSheet({ task, board, me, actions, onClose }: TaskSheetProps) {
  // Keep rendering the last task while the panel plays its exit animation
  const lastTask = useRef<UiTask | null>(task);
  if (task) lastTask.current = task;
  const shown = task ?? lastTask.current;
  const flushRef = useRef<() => void>(() => {});
  const panel = useResizablePanel(task != null);
  // Unsent comment text per task, so a half-written comment survives closing
  const draftsRef = useRef(new Map<string, MentionDoc>());

  const requestClose = useCallback(() => {
    flushRef.current();
    onClose();
  }, [onClose]);

  return (
    <Sheet open={task != null} onOpenChange={(open) => !open && requestClose()}>
      <SheetContent
        className="w-full gap-0 p-0 data-[state=closed]:duration-150 data-[state=open]:duration-200 data-[resizing]:transition-none sm:w-(--panel-w) sm:max-w-none motion-reduce:animate-none! motion-reduce:transition-none"
        style={panel.style}
        data-resizing={panel.dragging || undefined}
        onEscapeKeyDown={(event) => {
          // Fields that use Esc to cancel an edit mark themselves, so the
          // key reverts the edit instead of closing the whole panel
          const active = document.activeElement;
          if (active instanceof HTMLElement && active.closest("[data-escape-local]")) {
            event.preventDefault();
          }
        }}
        onCloseAutoFocus={(event) => {
          // Hand focus back to the card that opened the panel
          event.preventDefault();
          const id = lastTask.current?.id;
          if (id) {
            document
              .querySelector<HTMLElement>(`[data-task-id="${CSS.escape(id)}"]`)
              ?.focus();
          }
        }}
      >
        <PanelResizeHandle panel={panel} />
        <SheetTitle className="sr-only">Edit task</SheetTitle>
        <SheetDescription className="sr-only">
          Change the title, status, priority, assignee, due date or description.
          Changes save automatically.
        </SheetDescription>
        {shown ? (
          <SheetBody
            key={shown.id}
            task={shown}
            board={board}
            me={me}
            actions={actions}
            flushRef={flushRef}
            draftsRef={draftsRef}
            onClose={onClose}
          />
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

interface SheetBodyProps {
  task: UiTask;
  board: UiBoard;
  me: BoardUser | null;
  actions: BoardActions;
  flushRef: React.MutableRefObject<() => void>;
  draftsRef: React.MutableRefObject<Map<string, MentionDoc>>;
  onClose: () => void;
}

/** Local draft that adopts outside changes unless the user is mid-edit. */
function useDraft(serverValue: string) {
  const [draft, setDraft] = useState(serverValue);
  const lastServer = useRef(serverValue);
  useEffect(() => {
    if (serverValue === lastServer.current) return;
    const previous = lastServer.current;
    lastServer.current = serverValue;
    setDraft((d) => (d === previous ? serverValue : d));
  }, [serverValue]);
  return [draft, setDraft] as const;
}

function SheetBody({
  task,
  board,
  me,
  actions,
  flushRef,
  draftsRef,
  onClose,
}: SheetBodyProps) {
  const [title, setTitle] = useDraft(task.title);
  const [description, setDescription] = useDraft(task.description ?? "");
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const savedTimer = useRef<number | undefined>(undefined);
  const inFlight = useRef(0);

  const column = board.columns.find((c) => c.id === task.columnId);
  // Past weeks and finished, locked tasks can be read and commented on only
  const viewOnly =
    board.permissions.readOnly || !board.week.isCurrent || task.locked;
  const canDelete =
    !viewOnly &&
    (board.permissions.canReassign ||
      task.creator?.id === board.currentUserId);

  useEffect(() => () => window.clearTimeout(savedTimer.current), []);

  const track = useCallback(async (run: () => Promise<boolean>) => {
    window.clearTimeout(savedTimer.current);
    inFlight.current += 1;
    setSaveState("saving");
    const ok = await run();
    inFlight.current -= 1;
    if (inFlight.current > 0) return;
    setSaveState(ok ? "saved" : "error");
    if (ok) {
      savedTimer.current = window.setTimeout(() => setSaveState("idle"), 1800);
    }
  }, []);

  const save = useCallback(
    (patch: TaskPatch) => track(() => actions.updateTask(task.id, patch)),
    [actions, task.id, track],
  );

  const commitTitle = useCallback(() => {
    if (viewOnly) return;
    const next = title.trim();
    if (!next) {
      setTitle(task.title);
      return;
    }
    setTitle(next);
    if (next !== task.title) void save({ title: next });
  }, [save, setTitle, task.title, title, viewOnly]);

  const commitDescription = useCallback(() => {
    if (viewOnly) return;
    const next = description.trim();
    if (next !== (task.description ?? "")) {
      void save({ description: next || null });
    }
  }, [description, save, task.description, viewOnly]);

  useEffect(() => {
    flushRef.current = () => {
      commitTitle();
      commitDescription();
    };
  }, [commitDescription, commitTitle, flushRef]);

  const changeStatus = (columnId: string) => {
    if (viewOnly || columnId === task.columnId) return;
    const destination = board.columns.find((c) => c.id === columnId);
    if (!destination) return;
    void track(() =>
      actions.moveTask(task.id, columnId, destination.tasks.length),
    );
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-border pr-12 pl-5">
        <p className="min-w-0 truncate text-xs text-muted-foreground">
          {board.client.name}
          {column ? <span> / {column.name}</span> : null}
        </p>
        {viewOnly ? (
          <span className="shrink-0 rounded bg-muted px-1.5 text-xs leading-5 text-muted-foreground">
            View only
          </span>
        ) : (
          <SaveIndicator state={saveState} />
        )}
      </div>

      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
        <textarea
          value={title}
          rows={1}
          maxLength={200}
          aria-label="Task title"
          readOnly={viewOnly}
          data-escape-local={title !== task.title || undefined}
          onChange={(event) => setTitle(event.target.value.replace(/\n/g, " "))}
          onBlur={commitTitle}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === "Enter") {
              event.preventDefault();
              event.currentTarget.blur();
            } else if (event.key === "Escape") {
              // Revert the edit instead of closing the panel
              if (title !== task.title) {
                event.preventDefault();
                event.stopPropagation();
                setTitle(task.title);
              }
            }
          }}
          className="-mx-2 block w-[calc(100%+1rem)] resize-none rounded-md border border-transparent bg-transparent px-2 py-1 text-xl leading-snug font-semibold text-foreground outline-none [field-sizing:content] hover:bg-muted/60 focus-visible:border-ring focus-visible:bg-background focus-visible:ring-[3px] focus-visible:ring-ring/40"
        />

        <div className="-mx-2 space-y-0.5">
          <FieldRow label="Status" htmlFor="task-status">
            <StatusField
              board={board}
              value={task.columnId}
              onChange={changeStatus}
              disabled={viewOnly}
            />
          </FieldRow>
          <FieldRow label="Priority" htmlFor="task-priority">
            <PriorityField
              value={task.priority}
              disabled={viewOnly}
              onChange={(priority) => {
                if (priority !== task.priority) void save({ priority });
              }}
            />
          </FieldRow>
          <FieldRow label="Assignee" htmlFor="task-assignee">
            <AssigneeField
              board={board}
              current={task.assignee}
              disabled={viewOnly}
              me={me}
              onChange={(assigneeId) => void save({ assigneeId })}
            />
          </FieldRow>
          <FieldRow label="Due date" htmlFor="task-due">
            <DueDateField
              value={task.dueDate}
              inDoneLane={column?.isDone ?? false}
              disabled={viewOnly}
              onChange={(dueDate) => void save({ dueDate })}
            />
          </FieldRow>
          <FieldRow label="Topics" htmlFor="task-topics" top>
            <TopicsField
              options={mergeTopicOptions(board.topicOptions ?? [], task.topics ?? [])}
              selectedIds={(task.topics ?? []).map((t) => t.id)}
              onChange={(topicIds) => void save({ topicIds })}
              disabled={viewOnly}
            />
          </FieldRow>
          <FieldRow label="Shoots" htmlFor="task-shoots" top>
            <ShootsField
              options={mergeShootOptions(board.shootOptions ?? [], task.shoots ?? [])}
              selectedIds={(task.shoots ?? []).map((s) => s.id)}
              onChange={(shootIds) => void save({ shootIds })}
              disabled={viewOnly}
            />
          </FieldRow>
          <FieldRow label="Reels" htmlFor="task-reels" top>
            <ReelsField
              options={mergeReelOptions(board.reelOptions ?? [], task.reels ?? [])}
              selectedIds={(task.reels ?? []).map((r) => r.id)}
              onChange={(reelIds) => void save({ reelIds })}
              disabled={viewOnly}
            />
          </FieldRow>
        </div>

        <TaskDescription
          value={description}
          onChange={setDescription}
          onCommit={commitDescription}
          readOnly={viewOnly}
        />

        <TaskComments
          taskId={task.id}
          fallbackCount={task.commentCount ?? 0}
          board={board}
          me={me}
          actions={actions}
          draftsRef={draftsRef}
        />
      </div>

      <div className="flex shrink-0 items-center justify-between gap-3 border-t border-border px-5 py-3">
        <dl className="min-w-0 space-y-0.5 text-xs text-muted-foreground">
          <div className="truncate">
            Created {format(new Date(task.createdAt), "PP")}
            {task.creator ? ` by ${task.creator.name}` : ""}
          </div>
          <div className="truncate">
            Updated {formatDistanceToNow(new Date(task.updatedAt), { addSuffix: true })}
          </div>
        </dl>
        {canDelete ? (
          <Button
            variant="ghost"
            size="sm"
            className="text-destructive hover:bg-destructive/10 hover:text-destructive"
            onClick={() => setConfirmDelete(true)}
          >
            <Trash2 /> Delete
          </Button>
        ) : null}
      </div>

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent className="sm:max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this task?</AlertDialogTitle>
            <AlertDialogDescription>
              “{task.title}” will be removed from the board. This can’t be
              undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={() => {
                onClose();
                void actions.deleteTask(task.id);
              }}
            >
              Delete task
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function SaveIndicator({ state }: { state: SaveState }) {
  return (
    <p
      role="status"
      aria-live="polite"
      className={cn(
        "flex shrink-0 items-center gap-1 text-xs transition-opacity duration-150 motion-reduce:transition-none",
        state === "idle" ? "opacity-0" : "opacity-100",
        state === "error" ? "text-destructive" : "text-muted-foreground",
      )}
    >
      {state === "saving" ? (
        <>
          <Loader2 className="size-3 animate-spin motion-reduce:animate-none" aria-hidden />
          Saving…
        </>
      ) : state === "saved" ? (
        <>
          <Check className="size-3" aria-hidden />
          Saved
        </>
      ) : state === "error" ? (
        <>
          <AlertCircle className="size-3" aria-hidden />
          Couldn’t save
        </>
      ) : (
        ""
      )}
    </p>
  );
}
