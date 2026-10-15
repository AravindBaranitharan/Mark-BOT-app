"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { logger } from "@/lib/logger";
import type {
  BoardClientOption,
  BoardClientsDTO,
  BoardTeamOption,
  BoardColumnDTO,
  BoardDTO,
  BoardPriority,
  BoardReelRef,
  BoardTopicRef,
  BoardShootRef,
  BoardTaskDTO,
  BoardUser,
} from "@/lib/board/types";
import { BoardApiError, boardRequest, toBoardApiError } from "./api";
import { buildClientGroups, flattenGroups } from "./client-groups";
import {
  appendTaskTo,
  findTask,
  moveTaskIn,
  removeTaskFrom,
  updateTaskIn,
} from "./board-ops";
import type { UiBoard, UiTask } from "./board-types";
import { readUrlParam, writeUrlParam } from "./url-state";
import { prefersReducedMotion } from "./use-reduced-motion";

const STORAGE_KEY = "wynza:tasks:last-client";
/** Refetch on tab focus at most this often */
const REFOCUS_MIN_GAP_MS = 10_000;
const REFOCUS_DEBOUNCE_MS = 300;
/** How long created items keep their enter animation flag */
const FRESH_MS = 600;
const LEAVE_MS = 100;

export interface TaskPatch {
  title?: string;
  description?: string | null;
  priority?: BoardPriority;
  /** ISO string, or null to clear */
  dueDate?: string | null;
  assigneeId?: string | null;
  /** Replaces the whole list; [] clears it */
  shootIds?: string[];
  /** Replaces the whole list; [] clears it */
  reelIds?: string[];
  /** Replaces the whole list; [] clears it */
  topicIds?: string[];
}

export interface NewTaskInput {
  title: string;
  description?: string | null;
  priority?: BoardPriority;
  /** ISO string */
  dueDate?: string | null;
  assigneeId?: string | null;
  shootIds?: string[];
  reelIds?: string[];
  topicIds?: string[];
  columnId: string;
}

export interface ColumnPatch {
  name?: string;
  color?: string | null;
  isDone?: boolean;
}

export interface BoardActions {
  /** Resolves with the created task, or null when the API refused it */
  createTask: (input: NewTaskInput) => Promise<UiTask | null>;
  updateTask: (taskId: string, patch: TaskPatch) => Promise<boolean>;
  moveTask: (
    taskId: string,
    columnId: string,
    index: number,
  ) => Promise<boolean>;
  deleteTask: (taskId: string) => Promise<boolean>;
  addColumn: (name: string) => Promise<boolean>;
  updateColumn: (columnId: string, patch: ColumnPatch) => Promise<boolean>;
  /** Resolves with an error message, or null on success */
  deleteColumn: (columnId: string, moveTo?: string) => Promise<string | null>;
  reorderColumns: (columnIds: string[]) => Promise<boolean>;
  /** Keep a card's comment badge in step with its thread */
  adjustCommentCount: (taskId: string, delta: number) => void;
  setCommentCount: (taskId: string, count: number) => void;
}

type LoadState =
  | { status: "loading" }
  | { status: "error"; message: string; httpStatus: number }
  | { status: "ready" };

function readInitialClientId(): string | null {
  try {
    return (
      readUrlParam("client") ?? window.localStorage.getItem(STORAGE_KEY)
    );
  } catch {
    return null;
  }
}

function writeClientId(id: string) {
  try {
    window.localStorage.setItem(STORAGE_KEY, id);
  } catch {
    // storage unavailable: the choice just won't persist
  }
  writeUrlParam("client", id);
}

/** Resolve shoot ids to refs, from the board's options plus the task's own. */
function pickShoots(
  board: UiBoard,
  ids: string[],
  own: BoardShootRef[] = [],
): BoardShootRef[] {
  const pool = new Map<string, BoardShootRef>();
  for (const shoot of board.shootOptions ?? []) pool.set(shoot.id, shoot);
  for (const shoot of own) pool.set(shoot.id, shoot);
  return ids
    .map((id) => pool.get(id))
    .filter((s): s is BoardShootRef => s != null)
    .sort((a, b) => b.date.localeCompare(a.date));
}

/** Same as pickShoots, for reels. */
function pickReels(
  board: UiBoard,
  ids: string[],
  own: BoardReelRef[] = [],
): BoardReelRef[] {
  const pool = new Map<string, BoardReelRef>();
  for (const reel of board.reelOptions ?? []) pool.set(reel.id, reel);
  for (const reel of own) pool.set(reel.id, reel);
  return ids
    .map((id) => pool.get(id))
    .filter((r): r is BoardReelRef => r != null);
}

/** Same as pickShoots, for client topics. */
function pickTopics(
  board: UiBoard,
  ids: string[],
  own: BoardTopicRef[] = [],
): BoardTopicRef[] {
  const pool = new Map<string, BoardTopicRef>();
  for (const topic of board.topicOptions ?? []) pool.set(topic.id, topic);
  for (const topic of own) pool.set(topic.id, topic);
  return ids
    .map((id) => pool.get(id))
    .filter((t): t is BoardTopicRef => t != null)
    .sort((a, b) => b.month.localeCompare(a.month));
}

/** "YYYY-MM-DD" check for the ?week= parameter */
const WEEK_PARAM = /^\d{4}-\d{2}-\d{2}$/;

let tempCounter = 0;

export function useBoard(me: BoardUser | null) {
  const [clients, setClients] = useState<BoardClientOption[] | null>(null);
  const [myTeams, setMyTeams] = useState<BoardTeamOption[]>([]);
  const [clientsError, setClientsError] = useState<string | null>(null);
  const [clientId, setClientId] = useState<string | null>(null);
  const [board, setBoard] = useState<UiBoard | null>(null);
  const [boardState, setBoardState] = useState<LoadState>({
    status: "loading",
  });
  const [refreshing, setRefreshing] = useState(false);
  const [freshKeys, setFreshKeys] = useState<ReadonlySet<string>>(new Set());
  const [leavingIds, setLeavingIds] = useState<ReadonlySet<string>>(new Set());

  // Source of truth for synchronous reads inside handlers
  const boardRef = useRef<UiBoard | null>(null);
  const clientIdRef = useRef<string | null>(null);
  const meRef = useRef(me);
  meRef.current = me;
  const requestRef = useRef(0);
  const pendingRef = useRef(0);
  /** Set by the board while a card or column is being dragged */
  const dragLockRef = useRef(false);
  const lastLoadRef = useRef(0);
  /** Monday of the past week being viewed; null = the current week */
  const weekRef = useRef<string | null>(null);

  const commit = useCallback((next: UiBoard | null) => {
    boardRef.current = next;
    setBoard(next);
  }, []);

  const apply = useCallback(
    (fn: (b: UiBoard) => UiBoard) => {
      if (boardRef.current) commit(fn(boardRef.current));
    },
    [commit],
  );

  const markFresh = useCallback((key: string) => {
    setFreshKeys((prev) => new Set(prev).add(key));
    window.setTimeout(() => {
      setFreshKeys((prev) => {
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
    }, FRESH_MS);
  }, []);

  // ---- loading ----------------------------------------------------------

  const loadBoard = useCallback(
    async (
      id: string,
      mode: "switch" | "refresh" | "week",
      options?: { taskId?: string },
    ): Promise<UiBoard | null> => {
      const request = ++requestRef.current;
      if (mode === "switch") {
        commit(null);
        setBoardState({ status: "loading" });
      } else {
        setRefreshing(true);
      }
      // The current week is requested WITHOUT a week so the server can roll
      // unfinished work forward on its own after Monday.
      const query = options?.taskId
        ? `?taskId=${encodeURIComponent(options.taskId)}`
        : weekRef.current
          ? `?week=${weekRef.current}`
          : "";
      try {
        const data = await boardRequest<BoardDTO>(`/api/board/${id}${query}`);
        if (request !== requestRef.current) return null;
        lastLoadRef.current = Date.now();
        // Keep the viewed week in step with what the server answered
        weekRef.current = data.week.isCurrent ? null : data.week.start;
        writeUrlParam("week", weekRef.current);
        // Don't overwrite optimistic state or a drag in progress
        if (
          mode === "refresh" &&
          (pendingRef.current > 0 || dragLockRef.current)
        ) {
          return null;
        }
        commit(data as UiBoard);
        setBoardState({ status: "ready" });
        return data as UiBoard;
      } catch (error) {
        if (request !== requestRef.current) return null;
        const err = toBoardApiError(error);
        logger.error("Board load error:", err);
        if (mode === "week") {
          // Keep the board we have. A deep-link jump reports its own failure.
          if (!options?.taskId) toast.error(err.message);
          return null;
        }
        if (mode === "switch" || err.status === 404 || err.status === 403) {
          commit(null);
          setBoardState({
            status: "error",
            message: err.message,
            httpStatus: err.status,
          });
        }
        // A failed background refresh keeps the board we already have
        return null;
      } finally {
        if (request === requestRef.current) setRefreshing(false);
      }
    },
    [commit],
  );

  const openClient = useCallback(
    (id: string) => {
      clientIdRef.current = id;
      setClientId(id);
      writeClientId(id);
      void loadBoard(id, "switch");
    },
    [loadBoard],
  );

  /** A different client always starts on its current week. */
  const selectClient = useCallback(
    (id: string) => {
      weekRef.current = null;
      writeUrlParam("week", null);
      openClient(id);
    },
    [openClient],
  );

  /** Show a past week (its Monday), or the current week with null. */
  const selectWeek = useCallback(
    (start: string | null) => {
      const id = clientIdRef.current;
      if (!id) return;
      weekRef.current = start;
      void loadBoard(id, "week");
    },
    [loadBoard],
  );

  /** Load the week a task sits in (deep links). Resolves with that board. */
  const jumpToTask = useCallback(
    (taskId: string): Promise<UiBoard | null> => {
      const id = clientIdRef.current;
      if (!id) return Promise.resolve(null);
      return loadBoard(id, "week", { taskId });
    },
    [loadBoard],
  );

  const loadClients = useCallback(async () => {
    setClientsError(null);
    setClients(null);
    try {
      const data = await boardRequest<BoardClientsDTO>("/api/board/clients");
      const list = data.clients ?? [];
      const teams = data.myTeams ?? [];
      setMyTeams(teams);
      setClients(list);
      if (list.length === 0) return;
      // Remembered / linked client if still available, else the first client
      // of the first team in the switcher's order
      const remembered = readInitialClientId();
      const first = flattenGroups(buildClientGroups(list, teams))[0] ?? list[0];
      const initial = list.find((c) => c.id === remembered)?.id ?? first.id;
      // A ?week= in the URL is honoured for the first board only
      const linkedWeek = readUrlParam("week");
      weekRef.current =
        linkedWeek && WEEK_PARAM.test(linkedWeek) ? linkedWeek : null;
      openClient(initial);
    } catch (error) {
      const err = toBoardApiError(error);
      logger.error("Board clients load error:", err);
      setClientsError(err.message);
    }
  }, [openClient]);

  useEffect(() => {
    void loadClients();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const refresh = useCallback(() => {
    if (clientIdRef.current) void loadBoard(clientIdRef.current, "refresh");
  }, [loadBoard]);

  const retry = useCallback(() => {
    if (clientIdRef.current) {
      void loadBoard(clientIdRef.current, "switch");
    } else {
      void loadClients();
    }
  }, [loadBoard, loadClients]);

  // Refetch when the tab regains focus (debounced, rate-limited)
  useEffect(() => {
    let timer: number | undefined;
    const schedule = () => {
      if (document.visibilityState !== "visible") return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (Date.now() - lastLoadRef.current < REFOCUS_MIN_GAP_MS) return;
        refresh();
      }, REFOCUS_DEBOUNCE_MS);
    };
    window.addEventListener("focus", schedule);
    document.addEventListener("visibilitychange", schedule);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", schedule);
      document.removeEventListener("visibilitychange", schedule);
    };
  }, [refresh]);

  // ---- mutations --------------------------------------------------------

  /**
   * Run an API call with optional optimistic state. On failure the board is
   * rolled back to the pre-call snapshot, the API's message is toasted and,
   * once nothing else is in flight, the board is refetched so a rollback can
   * never leave it out of step with the server.
   */
  const mutate = useCallback(
    async <T,>(options: {
      optimistic?: (b: UiBoard) => UiBoard;
      request: () => Promise<T>;
      onSuccess?: (data: T, b: UiBoard) => UiBoard;
      onFail?: () => void;
      silentError?: boolean;
    }): Promise<{ ok: boolean; data?: T; error?: BoardApiError }> => {
      const snapshot = boardRef.current;
      const baseClientId = clientIdRef.current;
      if (options.optimistic) apply(options.optimistic);
      pendingRef.current += 1;
      let failed = false;
      try {
        const data = await options.request();
        if (clientIdRef.current === baseClientId && options.onSuccess) {
          apply((b) => options.onSuccess!(data, b));
        }
        return { ok: true, data };
      } catch (error) {
        failed = true;
        const err = toBoardApiError(error);
        logger.error("Board mutation error:", err);
        options.onFail?.();
        if (clientIdRef.current === baseClientId && snapshot) commit(snapshot);
        if (!options.silentError) toast.error(err.message);
        return { ok: false, error: err };
      } finally {
        pendingRef.current -= 1;
        if (failed && pendingRef.current === 0) refresh();
      }
    },
    [apply, commit, refresh],
  );

  const resolveAssignee = useCallback(
    (assigneeId: string | null, b: UiBoard): BoardUser | null | undefined => {
      if (assigneeId === null) return null;
      const known = b.assignableUsers.find((u) => u.id === assigneeId);
      if (known) return known;
      if (meRef.current && meRef.current.id === assigneeId) return meRef.current;
      return undefined;
    },
    [],
  );

  const createTask = useCallback(
    async (input: NewTaskInput): Promise<UiTask | null> => {
      const current = boardRef.current;
      const title = input.title.trim();
      // New tasks always belong to the current week
      if (!current || !title || !current.week.isCurrent) return null;
      const column = current.columns.find((c) => c.id === input.columnId);
      if (!column) return null;

      const description = input.description?.trim() || null;
      const priority = input.priority ?? "MEDIUM";
      const dueDate = input.dueDate ?? null;
      const assigneeId = input.assigneeId ?? null;

      const now = new Date().toISOString();
      const tempId = `temp-${++tempCounter}`;
      const temp: UiTask = {
        id: tempId,
        _key: tempId,
        _pending: true,
        title,
        description,
        priority,
        dueDate,
        position: column.tasks.length,
        completedAt: column.isDone ? now : null,
        columnId: column.id,
        clientId: current.client.id,
        assignee: resolveAssignee(assigneeId, current) ?? null,
        commentCount: 0,
        shoots: pickShoots(current, input.shootIds ?? []),
        reels: pickReels(current, input.reelIds ?? []),
        topics: pickTopics(current, input.topicIds ?? []),
        weekStart: current.week.start,
        createdWeekStart: current.week.start,
        locked: false,
        creator: meRef.current
          ? { id: meRef.current.id, name: meRef.current.name }
          : null,
        createdAt: now,
        updatedAt: now,
      };
      markFresh(tempId);

      // On failure `mutate` rolls the temporary card back and toasts the
      // API's message; the caller keeps the form open.
      const result = await mutate<BoardTaskDTO>({
        optimistic: (b) => appendTaskTo(b, column.id, temp),
        request: () =>
          boardRequest<BoardTaskDTO>(`/api/board/${current.client.id}/tasks`, {
            method: "POST",
            body: {
              title,
              description,
              priority,
              dueDate,
              assigneeId,
              shootIds: input.shootIds ?? [],
              reelIds: input.reelIds ?? [],
              topicIds: input.topicIds ?? [],
              columnId: column.id,
            },
          }),
        onSuccess: (server, b) =>
          updateTaskIn(b, tempId, () => ({ ...server, _key: tempId })),
      });
      return result.ok && result.data ? { ...result.data, _key: tempId } : null;
    },
    [markFresh, mutate, resolveAssignee],
  );

  const updateTask = useCallback(
    async (taskId: string, patch: TaskPatch) => {
      const current = boardRef.current;
      const found = current ? findTask(current, taskId) : null;
      if (!current || !found || found.task._pending) return false;

      const result = await mutate<BoardTaskDTO>({
        optimistic: (b) =>
          updateTaskIn(b, taskId, (t) => {
            const next: UiTask = { ...t };
            if (patch.title !== undefined) next.title = patch.title;
            if (patch.description !== undefined)
              next.description = patch.description || null;
            if (patch.priority !== undefined) next.priority = patch.priority;
            if (patch.dueDate !== undefined) next.dueDate = patch.dueDate;
            if (patch.shootIds !== undefined)
              next.shoots = pickShoots(b, patch.shootIds, t.shoots ?? []);
            if (patch.reelIds !== undefined)
              next.reels = pickReels(b, patch.reelIds, t.reels ?? []);
            if (patch.topicIds !== undefined)
              next.topics = pickTopics(b, patch.topicIds, t.topics ?? []);
            if (patch.assigneeId !== undefined) {
              const user = resolveAssignee(patch.assigneeId, b);
              if (user !== undefined) next.assignee = user;
            }
            return next;
          }),
        request: () =>
          boardRequest<BoardTaskDTO>(
            `/api/board/${current.client.id}/tasks/${taskId}`,
            { method: "PATCH", body: patch },
          ),
        // Merge only what was patched so a late response can't undo a newer edit
        onSuccess: (server, b) =>
          updateTaskIn(b, taskId, (t) => {
            const next: UiTask = { ...t, updatedAt: server.updatedAt };
            if (patch.title !== undefined) next.title = server.title;
            if (patch.description !== undefined)
              next.description = server.description;
            if (patch.priority !== undefined) next.priority = server.priority;
            if (patch.dueDate !== undefined) next.dueDate = server.dueDate;
            if (patch.assigneeId !== undefined) next.assignee = server.assignee;
            if (patch.shootIds !== undefined) next.shoots = server.shoots;
            if (patch.reelIds !== undefined) next.reels = server.reels;
            if (patch.topicIds !== undefined) next.topics = server.topics;
            return next;
          }),
      });
      return result.ok;
    },
    [mutate, resolveAssignee],
  );

  const moveTask = useCallback(
    async (taskId: string, columnId: string, index: number) => {
      const current = boardRef.current;
      const found = current ? findTask(current, taskId) : null;
      if (!current || !found || found.task._pending) return false;

      const result = await mutate<BoardTaskDTO>({
        optimistic: (b) => moveTaskIn(b, taskId, columnId, index),
        request: () =>
          boardRequest<BoardTaskDTO>(
            `/api/board/${current.client.id}/tasks/${taskId}/move`,
            { method: "POST", body: { columnId, index } },
          ),
        onSuccess: (server, b) => {
          const local = findTask(b, taskId);
          // Only adopt the server copy if no later move has happened
          if (!local || local.task.columnId !== server.columnId) return b;
          return updateTaskIn(b, taskId, (t) => ({
            ...server,
            _key: t._key,
          }));
        },
      });
      return result.ok;
    },
    [mutate],
  );

  const deleteTask = useCallback(
    async (taskId: string) => {
      const current = boardRef.current;
      const found = current ? findTask(current, taskId) : null;
      if (!current || !found || found.task._pending) return false;

      // Brief exit fade, then removal; skipped for reduced motion
      const delay = prefersReducedMotion() ? 0 : LEAVE_MS;
      let cancelled = false;
      setLeavingIds((prev) => new Set(prev).add(taskId));
      const timer = window.setTimeout(() => {
        if (cancelled) return;
        apply((b) => removeTaskFrom(b, taskId));
        setLeavingIds((prev) => {
          const next = new Set(prev);
          next.delete(taskId);
          return next;
        });
      }, delay);

      const result = await mutate<{ id: string }>({
        request: () =>
          boardRequest<{ id: string }>(
            `/api/board/${current.client.id}/tasks/${taskId}`,
            { method: "DELETE" },
          ),
        onFail: () => {
          cancelled = true;
          window.clearTimeout(timer);
          setLeavingIds((prev) => {
            const next = new Set(prev);
            next.delete(taskId);
            return next;
          });
        },
      });
      return result.ok;
    },
    [apply, mutate],
  );

  const addColumn = useCallback(
    async (name: string) => {
      const current = boardRef.current;
      if (!current) return false;
      const result = await mutate<BoardColumnDTO>({
        request: () =>
          boardRequest<BoardColumnDTO>(
            `/api/board/${current.client.id}/columns`,
            { method: "POST", body: { name } },
          ),
        onSuccess: (column, b) => ({
          ...b,
          columns: [...b.columns, { ...column, tasks: [] }],
        }),
      });
      if (result.ok) markFresh(result.data.id);
      return result.ok;
    },
    [markFresh, mutate],
  );

  const updateColumn = useCallback(
    async (columnId: string, patch: ColumnPatch) => {
      const current = boardRef.current;
      if (!current) return false;
      const now = new Date().toISOString();
      const result = await mutate<BoardColumnDTO>({
        optimistic: (b) => ({
          ...b,
          columns: b.columns.map((c) => {
            if (c.id !== columnId) return c;
            const next = { ...c };
            if (patch.name !== undefined) next.name = patch.name;
            if (patch.color !== undefined) next.color = patch.color;
            if (patch.isDone !== undefined && patch.isDone !== c.isDone) {
              next.isDone = patch.isDone;
              next.tasks = c.tasks.map((t) => ({
                ...t,
                completedAt: patch.isDone ? (t.completedAt ?? now) : null,
              }));
            }
            return next;
          }),
        }),
        request: () =>
          boardRequest<BoardColumnDTO>(
            `/api/board/${current.client.id}/columns/${columnId}`,
            { method: "PATCH", body: patch },
          ),
        onSuccess: (server, b) => ({
          ...b,
          columns: b.columns.map((c) =>
            c.id === columnId
              ? {
                  ...c,
                  name: server.name,
                  color: server.color,
                  isDone: server.isDone,
                }
              : c,
          ),
        }),
      });
      return result.ok;
    },
    [mutate],
  );

  const deleteColumn = useCallback(
    async (columnId: string, moveTo?: string) => {
      const current = boardRef.current;
      if (!current) return "The board is not loaded";
      const query = moveTo ? `?moveTo=${encodeURIComponent(moveTo)}` : "";
      const result = await mutate<{ id: string }>({
        request: () =>
          boardRequest<{ id: string }>(
            `/api/board/${current.client.id}/columns/${columnId}${query}`,
            { method: "DELETE" },
          ),
        onSuccess: (_data, b) => {
          const source = b.columns.find((c) => c.id === columnId);
          const target = moveTo
            ? b.columns.find((c) => c.id === moveTo)
            : undefined;
          return {
            ...b,
            columns: b.columns
              .filter((c) => c.id !== columnId)
              .map((c) =>
                target && c.id === target.id && source
                  ? {
                      ...c,
                      tasks: [
                        ...c.tasks,
                        ...source.tasks.map((t) => ({
                          ...t,
                          columnId: c.id,
                          completedAt: c.isDone
                            ? (t.completedAt ?? new Date().toISOString())
                            : null,
                        })),
                      ],
                    }
                  : c,
              ),
          };
        },
        // The dialog shows the message inline
        silentError: true,
      });
      return result.ok ? null : (result.error?.message ?? "Something went wrong");
    },
    [mutate],
  );

  const reorderColumns = useCallback(
    async (columnIds: string[]) => {
      const current = boardRef.current;
      if (!current) return false;
      const result = await mutate<{ columnIds: string[] }>({
        optimistic: (b) => {
          const byId = new Map(b.columns.map((c) => [c.id, c]));
          const ordered = columnIds
            .map((id) => byId.get(id))
            .filter((c): c is NonNullable<typeof c> => c != null);
          return ordered.length === b.columns.length
            ? { ...b, columns: ordered }
            : b;
        },
        request: () =>
          boardRequest<{ columnIds: string[] }>(
            `/api/board/${current.client.id}/columns/reorder`,
            { method: "PUT", body: { columnIds } },
          ),
      });
      return result.ok;
    },
    [mutate],
  );

  const adjustCommentCount = useCallback(
    (taskId: string, delta: number) => {
      apply((b) =>
        updateTaskIn(b, taskId, (t) => ({
          ...t,
          commentCount: Math.max(0, (t.commentCount ?? 0) + delta),
        })),
      );
    },
    [apply],
  );

  const setCommentCount = useCallback(
    (taskId: string, count: number) => {
      const found = boardRef.current ? findTask(boardRef.current, taskId) : null;
      if (!found || found.task.commentCount === count) return;
      apply((b) => updateTaskIn(b, taskId, (t) => ({ ...t, commentCount: count })));
    },
    [apply],
  );

  const actions: BoardActions = useMemo(
    () => ({
      createTask,
      updateTask,
      moveTask,
      deleteTask,
      addColumn,
      updateColumn,
      deleteColumn,
      reorderColumns,
      adjustCommentCount,
      setCommentCount,
    }),
    [
      createTask,
      updateTask,
      moveTask,
      deleteTask,
      addColumn,
      updateColumn,
      deleteColumn,
      reorderColumns,
      adjustCommentCount,
      setCommentCount,
    ],
  );

  return {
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
    refresh,
    retry,
    actions,
  };
}
