"use client";

import { memo, useEffect, useRef, useState } from "react";
import { format } from "date-fns";
import { MoreHorizontal, Pencil, Trash2, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { COMMENT_MAX_LENGTH } from "@/lib/board/schemas";
import type { BoardUser } from "@/lib/board/types";
import { UserAvatar } from "./assignee-avatar";
import { CommentBody } from "./comment-body";
import { shortAgo } from "./dates";
import { ExpandableText } from "./expandable-text";
import {
  docFromBody,
  docPlainLength,
  docToBody,
  type MentionDoc,
} from "./mention-text";
import { MentionTextarea } from "./mention-textarea";
import type { UiComment } from "./use-task-comments";

export const COMMENT_MAX = COMMENT_MAX_LENGTH;

interface CommentItemProps {
  comment: UiComment;
  canEdit: boolean;
  canDelete: boolean;
  currentUserId: string | null;
  /** People who can be @mentioned (current user excluded) */
  mentionUsers: BoardUser[];
  fresh: boolean;
  leaving: boolean;
  /** Minute counter: bumps re-render the relative time */
  tick: number;
  onEdit: (commentId: string, body: string) => Promise<boolean>;
  onDelete: (commentId: string) => Promise<boolean>;
}

function CommentItemImpl({
  comment,
  canEdit,
  canDelete,
  currentUserId,
  mentionUsers,
  fresh,
  leaving,
  onEdit,
  onDelete,
}: CommentItemProps) {
  const [editing, setEditing] = useState(false);
  const [doc, setDoc] = useState<MentionDoc>(() => docFromBody(comment.body));
  const [confirming, setConfirming] = useState(false);
  const editRef = useRef<HTMLTextAreaElement>(null);
  const skipRestoreFocus = useRef(false);

  const pending = comment._pending === true;
  const hasMenu = !pending && (canEdit || canDelete);
  const authorName = comment.author?.name ?? "Deleted user";
  const created = new Date(comment.createdAt);
  const serialized = docToBody(doc);
  const length = docPlainLength(doc);
  const canSave =
    serialized.length > 0 &&
    length <= COMMENT_MAX &&
    serialized !== comment.body;

  useEffect(() => {
    if (editing) {
      const el = editRef.current;
      el?.focus();
      el?.setSelectionRange(el.value.length, el.value.length);
    }
  }, [editing]);

  const save = () => {
    if (!canSave) return;
    setEditing(false);
    void onEdit(comment.id, serialized);
  };

  const cancel = () => {
    setDoc(docFromBody(comment.body));
    setEditing(false);
  };

  return (
    <li
      className={cn(
        "group/comment flex gap-2.5",
        fresh &&
          "animate-in fade-in-0 slide-in-from-bottom-1 duration-150 ease-out motion-reduce:animate-none",
        leaving &&
          "translate-y-0.5 opacity-0 transition-[opacity,transform] duration-100 ease-out motion-reduce:transition-none",
        pending && "opacity-60",
      )}
      aria-busy={pending || undefined}
    >
      {comment.author ? (
        <UserAvatar user={comment.author} className="size-7" textClassName="text-xs" />
      ) : (
        <span
          aria-hidden
          className="flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground"
        >
          <User className="size-3" />
        </span>
      )}

      <div className="min-w-0 flex-1">
        <div className="flex h-7 items-center gap-1.5 text-xs">
          <span
            className={cn(
              "truncate font-medium",
              comment.author ? "text-foreground" : "text-muted-foreground italic",
            )}
          >
            {authorName}
          </span>
          <time
            dateTime={comment.createdAt}
            title={format(created, "PPP 'at' p")}
            className="shrink-0 text-muted-foreground"
          >
            {pending ? "sending…" : shortAgo(comment.createdAt)}
          </time>
          {comment.edited && !pending ? (
            <span
              className="shrink-0 text-muted-foreground"
              title={`Edited ${format(new Date(comment.updatedAt), "PPP 'at' p")}`}
            >
              (edited)
            </span>
          ) : null}
          <span className="flex-1" />
          {hasMenu && !editing ? (
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="-my-1 -mr-1.5 size-8 text-muted-foreground opacity-60 hover:opacity-100 focus-visible:opacity-100 group-hover/comment:opacity-100 data-[state=open]:opacity-100"
                  aria-label={`Comment options, ${authorName}`}
                >
                  <MoreHorizontal className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                className="w-36"
                onCloseAutoFocus={(event) => {
                  if (skipRestoreFocus.current) {
                    event.preventDefault();
                    skipRestoreFocus.current = false;
                  }
                }}
              >
                {canEdit ? (
                  <DropdownMenuItem
                    onSelect={() => {
                      skipRestoreFocus.current = true;
                      setDoc(docFromBody(comment.body));
                      setEditing(true);
                    }}
                  >
                    <Pencil /> Edit
                  </DropdownMenuItem>
                ) : null}
                {canDelete ? (
                  <DropdownMenuItem
                    variant="destructive"
                    onSelect={() => {
                      skipRestoreFocus.current = true;
                      setConfirming(true);
                    }}
                  >
                    <Trash2 /> Delete
                  </DropdownMenuItem>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>

        {editing ? (
          <div className="mt-0.5 space-y-1.5">
            <MentionTextarea
              inputRef={editRef}
              doc={doc}
              onDocChange={setDoc}
              users={mentionUsers}
              rows={2}
              aria-label="Edit comment"
              escapeLocal
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  // Cancel the edit, not the whole panel
                  event.preventDefault();
                  event.stopPropagation();
                  cancel();
                } else if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
                  event.preventDefault();
                  save();
                }
              }}
              className="block max-h-40 min-h-16 w-full resize-none rounded-md border border-input bg-transparent px-2.5 py-1.5 text-sm leading-relaxed outline-none [field-sizing:content] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
            />
            <div className="flex items-center gap-2">
              <Button size="sm" className="h-7 px-2.5 text-xs" disabled={!canSave} onClick={save}>
                Save
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 px-2.5 text-xs"
                onClick={cancel}
              >
                Cancel
              </Button>
              <span
                className={cn(
                  "ml-auto text-xs tabular-nums",
                  length > COMMENT_MAX
                    ? "text-destructive"
                    : "text-muted-foreground",
                  length < COMMENT_MAX - 200 && "hidden",
                )}
                aria-live="polite"
              >
                {length} / {COMMENT_MAX}
              </span>
            </div>
          </div>
        ) : (
          <ExpandableText
            lines={6}
            className="text-sm leading-relaxed whitespace-pre-wrap text-foreground"
          >
            <CommentBody body={comment.body} currentUserId={currentUserId} />
          </ExpandableText>
        )}

        {confirming ? (
          <div
            role="alert"
            data-escape-local
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                setConfirming(false);
              }
            }}
            className="mt-1.5 flex items-center gap-2 text-xs text-muted-foreground"
          >
            <span>Delete this comment?</span>
            <Button
              variant="destructive"
              size="sm"
              className="h-7 px-2.5 text-xs"
              autoFocus
              onClick={() => {
                setConfirming(false);
                void onDelete(comment.id);
              }}
            >
              Delete
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-2.5 text-xs"
              onClick={() => setConfirming(false)}
            >
              Keep
            </Button>
          </div>
        ) : null}
      </div>
    </li>
  );
}

export const CommentItem = memo(CommentItemImpl);
