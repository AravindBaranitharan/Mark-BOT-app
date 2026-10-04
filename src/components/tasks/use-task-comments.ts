"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { logger } from "@/lib/logger";
import type { BoardCommentDTO, BoardUser } from "@/lib/board/types";
import { boardRequest, toBoardApiError } from "./api";
import { prefersReducedMotion } from "./use-reduced-motion";
import type { BoardActions } from "./use-board";

/** The API returns at most this many comments per task */
export const COMMENT_FETCH_LIMIT = 200;
const FRESH_MS = 600;
const LEAVE_MS = 100;

export type UiComment = BoardCommentDTO & {
  /** Stable React key (temp id of an optimistically posted comment) */
  _key?: string;
  /** Posted locally, API call still in flight */
  _pending?: boolean;
};

type ThreadState =
  | { state: "loading" }
  | { state: "error"; message: string }
  | { state: "ready" };

interface Options {
  clientId: string;
  taskId: string;
  me: BoardUser | null;
  actions: BoardActions;
}

let tempCounter = 0;

export function useTaskComments({ clientId, taskId, me, actions }: Options) {
  const [comments, setComments] = useState<UiComment[]>([]);
  const [thread, setThread] = useState<ThreadState>({ state: "loading" });
  const [freshKeys, setFreshKeys] = useState<ReadonlySet<string>>(new Set());
  const [leavingIds, setLeavingIds] = useState<ReadonlySet<string>>(new Set());

  // Synchronous source of truth for handlers
  const listRef = useRef<UiComment[]>([]);
  const requestRef = useRef(0);
  const actionsRef = useRef(actions);
  actionsRef.current = actions;

  const base = `/api/board/${clientId}/tasks/${taskId}/comments`;

  const commit = useCallback((next: UiComment[]) => {
    listRef.current = next;
    setComments(next);
  }, []);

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

  const load = useCallback(
    async (mode: "initial" | "silent") => {
      const request = ++requestRef.current;
      if (mode === "initial") setThread({ state: "loading" });
      try {
        const list = await boardRequest<BoardCommentDTO[]>(base);
        if (request !== requestRef.current) return;
        commit(list);
        setThread({ state: "ready" });
        // The badge on the card follows the real thread length
        if (list.length < COMMENT_FETCH_LIMIT) {
          actionsRef.current.setCommentCount(taskId, list.length);
        }
      } catch (error) {
        if (request !== requestRef.current) return;
        const err = toBoardApiError(error);
        logger.error("Comments load error:", err);
        if (mode === "initial") {
          setThread({ state: "error", message: err.message });
        }
      }
    },
    [base, commit, taskId],
  );

  useEffect(() => {
    void load("initial");
    return () => {
      requestRef.current += 1;
    };
  }, [load]);

  const post = useCallback(
    async (body: string): Promise<boolean> => {
      const now = new Date().toISOString();
      const tempId = `temp-c-${++tempCounter}`;
      const temp: UiComment = {
        id: tempId,
        _key: tempId,
        _pending: true,
        taskId,
        body,
        author: me,
        createdAt: now,
        updatedAt: now,
        edited: false,
      };
      markFresh(tempId);
      commit([...listRef.current, temp]);
      actionsRef.current.adjustCommentCount(taskId, 1);
      try {
        const saved = await boardRequest<BoardCommentDTO>(base, {
          method: "POST",
          body: { body },
        });
        commit(
          listRef.current.map((c) =>
            c.id === tempId ? { ...saved, _key: tempId } : c,
          ),
        );
        return true;
      } catch (error) {
        const err = toBoardApiError(error);
        logger.error("Comment post error:", err);
        commit(listRef.current.filter((c) => c.id !== tempId));
        actionsRef.current.adjustCommentCount(taskId, -1);
        toast.error(err.message);
        if (err.status === 404) void load("silent");
        return false;
      }
    },
    [base, commit, load, markFresh, me, taskId],
  );

  const edit = useCallback(
    async (commentId: string, body: string): Promise<boolean> => {
      const previous = listRef.current.find((c) => c.id === commentId);
      if (!previous || previous._pending) return false;
      commit(
        listRef.current.map((c) =>
          c.id === commentId ? { ...c, body, edited: true } : c,
        ),
      );
      try {
        const saved = await boardRequest<BoardCommentDTO>(
          `${base}/${commentId}`,
          { method: "PATCH", body: { body } },
        );
        commit(
          listRef.current.map((c) =>
            c.id === commentId ? { ...saved, _key: c._key } : c,
          ),
        );
        return true;
      } catch (error) {
        const err = toBoardApiError(error);
        logger.error("Comment edit error:", err);
        commit(listRef.current.map((c) => (c.id === commentId ? previous : c)));
        toast.error(err.message);
        if (err.status === 404) void load("silent");
        return false;
      }
    },
    [base, commit, load],
  );

  const remove = useCallback(
    async (commentId: string): Promise<boolean> => {
      const index = listRef.current.findIndex((c) => c.id === commentId);
      const previous = listRef.current[index];
      if (!previous || previous._pending) return false;

      const clearLeaving = () =>
        setLeavingIds((prev) => {
          const next = new Set(prev);
          next.delete(commentId);
          return next;
        });

      let removed = false;
      let cancelled = false;
      setLeavingIds((prev) => new Set(prev).add(commentId));
      const timer = window.setTimeout(
        () => {
          if (cancelled) return;
          removed = true;
          commit(listRef.current.filter((c) => c.id !== commentId));
          actionsRef.current.adjustCommentCount(taskId, -1);
          clearLeaving();
        },
        prefersReducedMotion() ? 0 : LEAVE_MS,
      );

      try {
        await boardRequest<{ id: string }>(`${base}/${commentId}`, {
          method: "DELETE",
        });
        return true;
      } catch (error) {
        const err = toBoardApiError(error);
        logger.error("Comment delete error:", err);
        cancelled = true;
        window.clearTimeout(timer);
        clearLeaving();
        if (removed) {
          const next = [...listRef.current];
          next.splice(Math.min(index, next.length), 0, previous);
          commit(next);
          actionsRef.current.adjustCommentCount(taskId, 1);
        }
        toast.error(err.message);
        if (err.status === 404) void load("silent");
        return false;
      }
    },
    [base, commit, load, taskId],
  );

  return {
    comments,
    thread,
    freshKeys,
    leavingIds,
    reload: () => load("initial"),
    post,
    edit,
    remove,
  };
}
