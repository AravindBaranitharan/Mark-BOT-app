"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import type { BoardUser } from "@/lib/board/types";
import type { UiTask } from "./board-types";
import { BoardFiltersBar } from "./board-filters";
import { WeekNavigator, formatWeekRange } from "./week-navigator";
import { countOpenTasks, findTask } from "./board-ops";
import {
  BoardSkeleton,
  EmptyWeekState,
  ErrorState,
  NoClientsState,
  NoResultsNotice,
  PastWeekBanner,
} from "./board-states";
import {
  EMPTY_FILTERS,
  hasActiveFilters,
  taskMatchesFilters,
  type BoardFilters,
} from "./board-types";
import { ClientSwitcher } from "./client-switcher";
import { CreateTaskSheet, type CreateRequest } from "./create-task-sheet";
import { TaskBoard } from "./task-board";
import { TaskSheet } from "./task-sheet";
import { writeUrlParam } from "./url-state";
import { useBoard } from "./use-board";

/** Fixed-height region inside DashboardLayout's padded main (header + p-4 + mb-4) */
const FRAME = "h-[calc(100dvh-var(--app-header-height)-3rem)] min-h-[420px]";

export function TasksView() {
  const { data: session } = useSession();
  const me = useMemo<BoardUser | null>(() => {
    const user = session?.user;
    if (!user?.id) return null;
    return {
      id: user.id,
      name: user.name || user.email,
      email: user.email,
      avatar: user.avatar ?? null,
      role: user.role,
    };
  }, [session]);

  const {
    clients,
    myTeams,
    clientsError,
    clientId,
    selectClient,
    selectWeek,
    jumpToTask,
    board,
    boardState,
    refreshing,
    freshKeys,
    leavingIds,
    dragLockRef,
    retry,
    actions,
  } = useBoard(me);

  const [filters, setFilters] = useState<BoardFilters>(EMPTY_FILTERS);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [createRequest, setCreateRequest] = useState<CreateRequest | null>(null);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const createKey = useRef(0);
  const searchParams = useSearchParams();
  const [showRefreshing, setShowRefreshing] = useState(false);

  // Dim the board only when a refresh is slow enough to notice
  useEffect(() => {
    if (!refreshing) {
      setShowRefreshing(false);
      return;
    }
    const timer = window.setTimeout(() => setShowRefreshing(true), 250);
    return () => window.clearTimeout(timer);
  }, [refreshing]);

  const selectedTask =
    board && selectedTaskId ? (findTask(board, selectedTaskId)?.task ?? null) : null;

  // The task vanished (deleted elsewhere, or board changed): drop the selection
  useEffect(() => {
    if (selectedTaskId && board && !selectedTask) setSelectedTaskId(null);
  }, [board, selectedTask, selectedTaskId]);

  const handleSelectClient = useCallback(
    (id: string) => {
      setFilters(EMPTY_FILTERS);
      setSelectedTaskId(null);
      setCreateRequest(null);
      selectClient(id);
    },
    [selectClient],
  );

  // ---- create panel ------------------------------------------------------

  const readOnly = board
    ? board.permissions.readOnly || !board.week.isCurrent
    : false;

  const openCreate = useCallback(
    (columnId?: string) => {
      const target = columnId ?? board?.columns[0]?.id;
      // Past weeks are view-only; new tasks always go to the current week
      if (!target || !board || board.permissions.readOnly || !board.week.isCurrent) {
        return;
      }
      setSelectedTaskId(null);
      createKey.current += 1;
      setCreateRequest({ columnId: target, key: createKey.current });
    },
    [board],
  );

  const handleCreated = useCallback((task: UiTask) => {
    setCreateRequest(null);
    setHighlightId(task.id);
    window.setTimeout(() => setHighlightId(null), 1200);
    // Wait for the panel to unmount and the card to render, then reveal it
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        document
          .querySelector<HTMLElement>(`[data-task-id="${CSS.escape(task.id)}"]`)
          ?.scrollIntoView({ block: "nearest", inline: "nearest" });
      }),
    );
  }, []);

  // "c" opens the create panel, unless the user is typing or a layer is open
  useEffect(() => {
    if (!board || readOnly) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "c" || event.repeat || event.defaultPrevented) return;
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
      ) {
        return;
      }
      if (
        dragLockRef.current ||
        document.querySelector(
          '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]',
        )
      ) {
        return;
      }
      event.preventDefault();
      openCreate();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [board, dragLockRef, openCreate, readOnly]);

  // ---- ?task= deep link (notifications link here) -----------------------

  const linkedTask = searchParams.get("task");
  const linkedClient = searchParams.get("client");
  const handledLink = useRef("");

  useEffect(() => {
    if (!linkedTask) {
      handledLink.current = "";
      return;
    }
    if (!clients) return;
    const key = `${linkedClient}|${linkedTask}`;
    if (handledLink.current === key) return;
    // Our own URL sync for a task that is already open
    if (linkedTask === selectedTaskId) {
      handledLink.current = key;
      return;
    }
    // Wrong board: switch first, then this effect runs again
    if (
      linkedClient &&
      linkedClient !== clientId &&
      clients.some((c) => c.id === linkedClient)
    ) {
      handleSelectClient(linkedClient);
      return;
    }
    if (boardState.status === "error") {
      handledLink.current = key;
      writeUrlParam("task", null);
      return;
    }
    if (!board || boardState.status !== "ready") return;
    handledLink.current = key;
    if (findTask(board, linkedTask)) {
      setCreateRequest(null);
      setSelectedTaskId(linkedTask);
    } else {
      // Not on the week we loaded: ask the server which week it sits in
      void jumpToTask(linkedTask).then((next) => {
        if (next && findTask(next, linkedTask)) {
          setCreateRequest(null);
          setSelectedTaskId(linkedTask);
        } else {
          toast.error("Task not found");
          writeUrlParam("task", null);
        }
      });
    }
  }, [
    jumpToTask,
    board,
    boardState.status,
    clientId,
    clients,
    handleSelectClient,
    linkedClient,
    linkedTask,
    selectedTaskId,
  ]);

  // Keep ?task= in step with the open panel (replaceState: no history spam)
  const previousSelected = useRef<string | null>(null);
  useEffect(() => {
    if (selectedTaskId) writeUrlParam("task", selectedTaskId);
    else if (previousSelected.current) writeUrlParam("task", null);
    previousSelected.current = selectedTaskId;
  }, [selectedTaskId]);

  const stats = useMemo(() => {
    if (!board) return { visible: 0, total: 0, open: 0, carried: 0 };
    let visible = 0;
    let total = 0;
    let carried = 0;
    for (const column of board.columns) {
      total += column.tasks.length;
      for (const task of column.tasks) {
        if (taskMatchesFilters(task, filters, board.currentUserId)) visible += 1;
        if (task.createdWeekStart < board.week.start) carried += 1;
      }
    }
    return {
      visible,
      total,
      open: countOpenTasks(board),
      carried: board.week.isCurrent ? carried : 0,
    };
  }, [board, filters]);

  const filtering = hasActiveFilters(filters);
  const ready = board != null && boardState.status === "ready";

  // ---- states before a client is known ---------------------------------

  if (clientsError) {
    return (
      <div className={cn("flex flex-col gap-3", FRAME)}>
        <PageTitle subtitle="One board per client" />
        <ErrorState
          title="Couldn’t load your clients"
          message={clientsError}
          onRetry={retry}
        />
      </div>
    );
  }

  if (clients === null) {
    return (
      <div className={cn("flex flex-col gap-3", FRAME)}>
        <div className="flex min-h-12 items-center justify-between gap-4">
          <PageTitle subtitle="One board per client" />
          <Skeleton className="h-9 w-64 motion-reduce:animate-none" />
        </div>
        <div className="min-h-0 flex-1">
          <BoardSkeleton />
        </div>
      </div>
    );
  }

  return (
    <div className={cn("flex flex-col gap-3", FRAME)}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <PageTitle
          subtitle={
            ready
              ? readOnly
                ? `${stats.total} finished on ${board.client.name}`
                : `${stats.open} open · ${stats.total} total on ${board.client.name}${
                    stats.carried > 0
                      ? ` · ${stats.carried} carried over from earlier weeks`
                      : ""
                  }`
              : "One board per client"
          }
        />
        <div className="flex w-full items-center gap-2 sm:w-auto">
          <ClientSwitcher
            clients={clients}
            myTeams={myTeams}
            selectedId={clientId}
            selectedOpenTasks={ready && !readOnly ? stats.open : undefined}
            onSelect={handleSelectClient}
          />
          {board ? (
            <WeekNavigator
              week={board.week}
              pastWeeks={board.pastWeeks ?? []}
              busy={refreshing}
              onSelect={selectWeek}
            />
          ) : null}
          {readOnly ? null : (
            <Button
              className="shrink-0"
              disabled={!ready || board.columns.length === 0}
              onClick={() => openCreate()}
            >
              <Plus /> New task
            </Button>
          )}
        </div>
      </div>

      {ready ? (
        <BoardFiltersBar
          filters={filters}
          onChange={setFilters}
          users={board.assignableUsers}
          visibleTasks={stats.visible}
          totalTasks={stats.total}
        />
      ) : null}

      {ready && readOnly ? (
        <PastWeekBanner
          range={formatWeekRange(board.week.start, board.week.end)}
          onBack={() => selectWeek(null)}
        />
      ) : null}

      {ready && filtering && stats.total > 0 && stats.visible === 0 ? (
        <NoResultsNotice onClear={() => setFilters(EMPTY_FILTERS)} />
      ) : null}

      <div
        aria-busy={refreshing || boardState.status === "loading"}
        className={cn(
          "min-h-0 flex-1 transition-opacity duration-150 motion-reduce:transition-none",
          showRefreshing && ready && "opacity-60",
        )}
      >
        {clients.length === 0 ? (
          <NoClientsState teamNames={myTeams.map((t) => t.name)} />
        ) : boardState.status === "error" ? (
          <ErrorState
            title={
              boardState.httpStatus === 403 || boardState.httpStatus === 404
                ? "You can’t open this board"
                : "Couldn’t load the board"
            }
            message={boardState.message}
            onRetry={retry}
          />
        ) : ready && readOnly && stats.total === 0 ? (
          <EmptyWeekState />
        ) : ready ? (
          <TaskBoard
            board={board}
            filters={filters}
            actions={actions}
            freshKeys={freshKeys}
            leavingIds={leavingIds}
            dragLockRef={dragLockRef}
            selectedTaskId={selectedTaskId}
            highlightId={highlightId}
            onAddTask={openCreate}
            onOpenTask={setSelectedTaskId}
          />
        ) : (
          <BoardSkeleton />
        )}
      </div>

      {board && !readOnly ? (
        <CreateTaskSheet
          request={createRequest}
          board={board}
          me={me}
          actions={actions}
          onClose={() => setCreateRequest(null)}
          onCreated={handleCreated}
        />
      ) : null}

      {board ? (
        <TaskSheet
          task={selectedTask}
          board={board}
          me={me}
          actions={actions}
          onClose={() => setSelectedTaskId(null)}
        />
      ) : null}
    </div>
  );
}

function PageTitle({ subtitle }: { subtitle: string }) {
  return (
    <div className="min-w-0">
      <h1 className="text-xl leading-7 font-semibold text-foreground">Tasks</h1>
      <p className="truncate text-sm text-muted-foreground">{subtitle}</p>
    </div>
  );
}
