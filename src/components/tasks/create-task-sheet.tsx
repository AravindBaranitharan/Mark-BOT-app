"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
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
import { Checkbox } from "@/components/ui/checkbox";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import type { BoardPriority, BoardUser } from "@/lib/board/types";
import type { UiBoard, UiTask } from "./board-types";
import { PanelResizeHandle } from "./panel-resize-handle";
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
import type { BoardActions } from "./use-board";
import { useResizablePanel } from "./use-resizable-panel";

export interface CreateRequest {
  /** Column the "+" (or "New task") pre-selects */
  columnId: string;
  /** Changes on every open so the form starts fresh */
  key: number;
}

interface CreateTaskSheetProps {
  request: CreateRequest | null;
  board: UiBoard;
  me: BoardUser | null;
  actions: BoardActions;
  onClose: () => void;
  /** The task was created (and "Create another" is off) */
  onCreated: (task: UiTask) => void;
}

/**
 * "Create task" panel: the same layout and field components as the edit
 * panel, but nothing is sent until the form is submitted.
 */
export function CreateTaskSheet({
  request,
  board,
  me,
  actions,
  onClose,
  onCreated,
}: CreateTaskSheetProps) {
  const lastRequest = useRef<CreateRequest | null>(request);
  if (request) lastRequest.current = request;
  const shown = request ?? lastRequest.current;
  const requestCloseRef = useRef<() => void>(onClose);
  const panel = useResizablePanel(request != null);

  return (
    <Sheet
      open={request != null}
      onOpenChange={(open) => {
        if (!open) requestCloseRef.current();
      }}
    >
      <SheetContent
        className="w-full gap-0 p-0 data-[state=closed]:duration-150 data-[state=open]:duration-200 data-[resizing]:transition-none sm:w-(--panel-w) sm:max-w-none motion-reduce:animate-none! motion-reduce:transition-none"
        style={panel.style}
        data-resizing={panel.dragging || undefined}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          document
            .querySelector<HTMLElement>("[data-create-title]")
            ?.focus();
        }}
      >
        <PanelResizeHandle panel={panel} />
        <SheetDescription className="sr-only">
          Fill in the details and create the task. Press Ctrl or Command and
          Enter to submit.
        </SheetDescription>
        {shown ? (
          <CreateBody
            key={shown.key}
            initialColumnId={shown.columnId}
            board={board}
            me={me}
            actions={actions}
            requestCloseRef={requestCloseRef}
            onClose={onClose}
            onCreated={onCreated}
          />
        ) : (
          <SheetTitle className="sr-only">Create task</SheetTitle>
        )}
      </SheetContent>
    </Sheet>
  );
}

interface Baseline {
  columnId: string;
  priority: BoardPriority;
  assigneeId: string | null;
  dueDate: string | null;
  shootIds: string[];
  reelIds: string[];
  topicIds: string[];
}

interface CreateBodyProps {
  initialColumnId: string;
  board: UiBoard;
  me: BoardUser | null;
  actions: BoardActions;
  requestCloseRef: React.MutableRefObject<() => void>;
  onClose: () => void;
  onCreated: (task: UiTask) => void;
}

function CreateBody({
  initialColumnId,
  board,
  me,
  actions,
  requestCloseRef,
  onClose,
  onCreated,
}: CreateBodyProps) {
  const firstColumnId = board.columns[0]?.id ?? "";
  const startColumn = board.columns.some((c) => c.id === initialColumnId)
    ? initialColumnId
    : firstColumnId;

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [columnId, setColumnId] = useState(startColumn);
  const [priority, setPriority] = useState<BoardPriority>("MEDIUM");
  const [assigneeId, setAssigneeId] = useState<string | null>(null);
  const [dueDate, setDueDate] = useState<string | null>(null);
  const [shootIds, setShootIds] = useState<string[]>([]);
  const [reelIds, setReelIds] = useState<string[]>([]);
  const [topicIds, setTopicIds] = useState<string[]>([]);
  const [createAnother, setCreateAnother] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [titleError, setTitleError] = useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [baseline, setBaseline] = useState<Baseline>({
    columnId: startColumn,
    priority: "MEDIUM",
    assigneeId: null,
    dueDate: null,
    shootIds: [],
    reelIds: [],
    topicIds: [],
  });
  const titleRef = useRef<HTMLTextAreaElement>(null);

  const column = board.columns.find((c) => c.id === columnId);
  const assignee: BoardUser | null =
    assigneeId === null
      ? null
      : (board.assignableUsers.find((u) => u.id === assigneeId) ??
        (me && me.id === assigneeId ? me : null));

  const dirty =
    title.trim() !== "" ||
    description.trim() !== "" ||
    columnId !== baseline.columnId ||
    priority !== baseline.priority ||
    assigneeId !== baseline.assigneeId ||
    dueDate !== baseline.dueDate ||
    shootIds.join(",") !== baseline.shootIds.join(",") ||
    reelIds.join(",") !== baseline.reelIds.join(",") ||
    topicIds.join(",") !== baseline.topicIds.join(",");

  // Latest close handler for the Sheet's onOpenChange (Esc, overlay, X)
  useEffect(() => {
    requestCloseRef.current = () => {
      if (submitting) return;
      if (dirty) setConfirmDiscard(true);
      else onClose();
    };
  }, [dirty, submitting, onClose, requestCloseRef]);

  const submit = async () => {
    if (submitting) return;
    const trimmed = title.trim();
    if (!trimmed) {
      setTitleError("Give the task a title");
      titleRef.current?.focus();
      return;
    }
    setSubmitting(true);
    const created = await actions.createTask({
      title: trimmed,
      description,
      priority,
      dueDate,
      assigneeId,
      shootIds,
      reelIds,
      topicIds,
      columnId,
    });
    setSubmitting(false);
    // Failure: the API's message was already toasted; keep everything typed
    if (!created) return;

    if (createAnother) {
      toast.success("Task created");
      setTitle("");
      setDescription("");
      setTitleError(null);
      setBaseline({
        columnId,
        priority,
        assigneeId,
        dueDate,
        shootIds,
        reelIds,
        topicIds,
      });
      titleRef.current?.focus();
    } else {
      onCreated(created);
    }
  };

  return (
    <div
      className="flex h-full min-h-0 flex-col"
      onKeyDown={(event) => {
        if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
          event.preventDefault();
          void submit();
        }
      }}
    >
      <div className="flex h-12 shrink-0 items-center gap-2 border-b border-border pr-12 pl-5">
        <SheetTitle className="text-base">Create task</SheetTitle>
        <p className="min-w-0 truncate text-xs text-muted-foreground">
          {board.client.name}
        </p>
      </div>

      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
        <div>
          <textarea
            ref={titleRef}
            data-create-title
            value={title}
            rows={1}
            maxLength={200}
            autoFocus
            placeholder="Task title"
            aria-label="Task title"
            aria-required
            aria-invalid={titleError ? true : undefined}
            aria-describedby={titleError ? "create-title-error" : undefined}
            onChange={(event) => {
              setTitle(event.target.value.replace(/\n/g, " "));
              if (titleError) setTitleError(null);
            }}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return;
              if (event.key === "Enter" && !event.ctrlKey && !event.metaKey) {
                // A title is one line: Enter moves on to the description
                event.preventDefault();
                document.getElementById("create-description")?.focus();
              }
            }}
            className={cn(
              "-mx-2 block w-[calc(100%+1rem)] resize-none rounded-md border border-transparent bg-transparent px-2 py-1 text-xl leading-snug font-semibold text-foreground outline-none [field-sizing:content] placeholder:text-muted-foreground/70 hover:bg-muted/60 focus-visible:border-ring focus-visible:bg-background focus-visible:ring-[3px] focus-visible:ring-ring/40",
              titleError && "border-destructive",
            )}
          />
          {titleError ? (
            <p id="create-title-error" role="alert" className="mt-1 text-xs text-destructive">
              {titleError}
            </p>
          ) : null}
        </div>

        <div className="-mx-2 space-y-0.5">
          <FieldRow label="Status" htmlFor="task-status">
            <StatusField board={board} value={columnId} onChange={setColumnId} />
          </FieldRow>
          <FieldRow label="Priority" htmlFor="task-priority">
            <PriorityField value={priority} onChange={setPriority} />
          </FieldRow>
          <FieldRow label="Assignee" htmlFor="task-assignee">
            <AssigneeField
              board={board}
              current={assignee}
              me={me}
              onChange={setAssigneeId}
            />
          </FieldRow>
          <FieldRow label="Due date" htmlFor="task-due">
            <DueDateField
              value={dueDate}
              inDoneLane={column?.isDone ?? false}
              onChange={setDueDate}
            />
          </FieldRow>
          <FieldRow label="Topics" htmlFor="task-topics" top>
            <TopicsField
              options={mergeTopicOptions(board.topicOptions ?? [], [])}
              selectedIds={topicIds}
              onChange={setTopicIds}
            />
          </FieldRow>
          <FieldRow label="Shoots" htmlFor="task-shoots" top>
            <ShootsField
              options={mergeShootOptions(board.shootOptions ?? [], [])}
              selectedIds={shootIds}
              onChange={setShootIds}
            />
          </FieldRow>
          <FieldRow label="Reels" htmlFor="task-reels" top>
            <ReelsField
              options={mergeReelOptions(board.reelOptions ?? [], [])}
              selectedIds={reelIds}
              onChange={setReelIds}
            />
          </FieldRow>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="create-description"
            className="text-xs font-medium text-muted-foreground"
          >
            Description
          </label>
          <Textarea
            id="create-description"
            value={description}
            maxLength={5000}
            placeholder="Add more detail, links or acceptance notes…"
            onChange={(event) => setDescription(event.target.value)}
            // About 12 rows, then it scrolls so the footer stays in view
            className="max-h-[17rem] min-h-32 resize-none overflow-y-auto text-sm leading-relaxed md:text-sm"
          />
        </div>
      </div>

      <div className="flex shrink-0 items-center justify-between gap-3 border-t border-border px-5 py-3">
        <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground select-none">
          <Checkbox
            checked={createAnother}
            onCheckedChange={(checked) => setCreateAnother(checked === true)}
          />
          Create another
        </label>
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            disabled={submitting}
            onClick={() => requestCloseRef.current()}
          >
            Cancel
          </Button>
          <Button size="sm" disabled={submitting} onClick={() => void submit()}>
            {submitting ? (
              <Loader2 className="animate-spin motion-reduce:animate-none" />
            ) : null}
            Create task
          </Button>
        </div>
      </div>

      <AlertDialog open={confirmDiscard} onOpenChange={setConfirmDiscard}>
        <AlertDialogContent className="sm:max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>Discard this task?</AlertDialogTitle>
            <AlertDialogDescription>
              What you’ve entered won’t be saved.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep editing</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={onClose}
            >
              Discard
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
