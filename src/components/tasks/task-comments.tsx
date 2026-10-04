"use client";

import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
} from "react";
import { MessageSquare, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { BoardUser } from "@/lib/board/types";
import type { UiBoard } from "./board-types";
import { CommentComposer } from "./comment-composer";
import { CommentItem } from "./comment-item";
import type { BoardActions } from "./use-board";
import type { MentionDoc } from "./mention-text";
import { EMPTY_DOC } from "./mention-text";
import { useTaskComments } from "./use-task-comments";

interface TaskCommentsProps {
  taskId: string;
  /** Count from the board, shown until the thread has loaded */
  fallbackCount: number;
  board: UiBoard;
  me: BoardUser | null;
  actions: BoardActions;
  /** Unsent composer text per task, kept while the page is open */
  draftsRef: MutableRefObject<Map<string, MentionDoc>>;
}

export function TaskComments({
  taskId,
  fallbackCount,
  board,
  me,
  actions,
  draftsRef,
}: TaskCommentsProps) {
  const { comments, thread, freshKeys, leavingIds, reload, post, edit, remove } =
    useTaskComments({ clientId: board.client.id, taskId, me, actions });

  const listRef = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const [tick, setTick] = useState(0);
  const isLead = board.permissions.canManageColumns;
  const mentionUsers = useMemo(
    () => board.assignableUsers.filter((u) => u.id !== board.currentUserId),
    [board.assignableUsers, board.currentUserId],
  );

  // Keep "2h ago" labels honest while the panel stays open
  useEffect(() => {
    const timer = window.setInterval(() => setTick((t) => t + 1), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  // Newest comment in view: when the thread first loads and after a post
  useLayoutEffect(() => {
    const el = listRef.current;
    if (el && stickToBottom.current && thread.state === "ready") {
      el.scrollTop = el.scrollHeight;
      stickToBottom.current = false;
    }
  }, [comments.length, thread.state]);

  const handlePost = (body: string) => {
    stickToBottom.current = true;
    draftsRef.current.delete(taskId);
    return post(body);
  };

  return (
    <section aria-labelledby="task-comments-heading" className="space-y-3">
      <div className="flex items-center gap-2">
        <h3 id="task-comments-heading" className="text-xs font-medium text-muted-foreground">
          Comments
        </h3>
        <span className="rounded-full bg-muted px-1.5 text-xs leading-5 font-medium text-muted-foreground tabular-nums">
          {thread.state === "ready" ? comments.length : fallbackCount}
        </span>
      </div>

      {thread.state === "loading" ? (
        <div role="status" aria-label="Loading comments" className="space-y-3">
          {[0, 1].map((i) => (
            <div key={i} className="flex gap-2.5">
              <Skeleton className="size-7 shrink-0 rounded-full motion-reduce:animate-none" />
              <div className="flex-1 space-y-1.5 pt-1">
                <Skeleton className="h-3 w-28 motion-reduce:animate-none" />
                <Skeleton className="h-3 w-full motion-reduce:animate-none" />
                <Skeleton className="h-3 w-2/3 motion-reduce:animate-none" />
              </div>
            </div>
          ))}
        </div>
      ) : thread.state === "error" ? (
        <div className="flex flex-col items-start gap-2 rounded-[10px] border border-dashed border-border px-3 py-3">
          <p role="alert" className="text-sm text-muted-foreground">
            Couldn’t load comments. {thread.message}
          </p>
          <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => void reload()}>
            <RefreshCw /> Retry
          </Button>
        </div>
      ) : comments.length === 0 ? (
        <div className="flex items-center gap-2 rounded-[10px] border border-dashed border-border px-3 py-3 text-sm text-muted-foreground">
          <MessageSquare className="size-4 shrink-0" aria-hidden />
          No comments yet — start the conversation
        </div>
      ) : (
        <div
          ref={listRef}
          className="-mx-1 max-h-80 overflow-y-auto overscroll-contain px-1"
        >
          <ul className="space-y-3.5" aria-label="Comments">
            {comments.map((comment) => {
              const own = !!me && comment.author?.id === me.id;
              return (
                <CommentItem
                  key={comment._key ?? comment.id}
                  comment={comment}
                  canEdit={own}
                  canDelete={own || isLead}
                  currentUserId={me?.id ?? null}
                  mentionUsers={mentionUsers}
                  fresh={freshKeys.has(comment._key ?? comment.id)}
                  leaving={leavingIds.has(comment.id)}
                  tick={tick}
                  onEdit={edit}
                  onDelete={remove}
                />
              );
            })}
          </ul>
        </div>
      )}

      {thread.state === "ready" ? (
        <CommentComposer
          // Fresh state when the task changes; drafts are restored from the map
          key={taskId}
          me={me}
          mentionUsers={mentionUsers}
          initialDoc={draftsRef.current.get(taskId) ?? EMPTY_DOC}
          onDraftChange={(doc) => {
            if (doc.text) draftsRef.current.set(taskId, doc);
            else draftsRef.current.delete(taskId);
          }}
          onPost={handlePost}
        />
      ) : null}
    </section>
  );
}
