"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { BoardUser } from "@/lib/board/types";
import { UserAvatar } from "./assignee-avatar";
import { COMMENT_MAX } from "./comment-item";
import {
  EMPTY_DOC,
  docPlainLength,
  docToBody,
  type MentionDoc,
} from "./mention-text";
import { MentionTextarea } from "./mention-textarea";

/** Counter only appears close to the limit */
const COUNTER_FROM = 1800;

interface CommentComposerProps {
  me: BoardUser | null;
  /** People who can be @mentioned (current user excluded) */
  mentionUsers: BoardUser[];
  /** Draft restored from an earlier, unsent comment */
  initialDoc: MentionDoc;
  onDraftChange: (doc: MentionDoc) => void;
  /** Resolves false when posting failed (the text is then restored) */
  onPost: (body: string) => Promise<boolean>;
}

export function CommentComposer({
  me,
  mentionUsers,
  initialDoc,
  onDraftChange,
  onPost,
}: CommentComposerProps) {
  const [doc, setDoc] = useState<MentionDoc>(initialDoc);
  const [posting, setPosting] = useState(false);

  const body = docToBody(doc);
  const length = docPlainLength(doc);
  const over = length > COMMENT_MAX;
  const canPost = body.length > 0 && !over && !posting;

  const update = (next: MentionDoc) => {
    setDoc(next);
    onDraftChange(next);
  };

  const submit = async () => {
    if (!canPost) return;
    const sent = doc;
    update(EMPTY_DOC);
    setPosting(true);
    const ok = await onPost(docToBody(sent));
    setPosting(false);
    if (!ok) {
      // Put the draft back unless the user already started something new
      setDoc((current) => {
        if (current.text.trim()) return current;
        onDraftChange(sent);
        return sent;
      });
    }
  };

  return (
    <div className="flex gap-2.5">
      {me ? (
        <UserAvatar user={me} className="size-7" textClassName="text-xs" />
      ) : (
        <span aria-hidden className="size-7 shrink-0 rounded-full bg-muted" />
      )}
      <div className="min-w-0 flex-1 space-y-1.5">
        <MentionTextarea
          doc={doc}
          onDocChange={update}
          users={mentionUsers}
          rows={1}
          aria-label="Write a comment"
          placeholder="Write a comment…"
          onKeyDown={(event) => {
            if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
              event.preventDefault();
              void submit();
            }
          }}
          className="block max-h-[7.75rem] min-h-9 w-full resize-none rounded-md border border-input bg-transparent px-2.5 py-1.5 text-sm leading-relaxed outline-none [field-sizing:content] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
        />
        <div className="flex items-center gap-2">
          <p className="text-xs text-muted-foreground">
            Ctrl/⌘ + Enter to post · @ to mention
          </p>
          {length >= COUNTER_FROM ? (
            <p
              aria-live="polite"
              className={cn(
                "text-xs tabular-nums",
                over ? "font-medium text-destructive" : "text-muted-foreground",
              )}
            >
              {length} / {COMMENT_MAX}
            </p>
          ) : null}
          <Button
            size="sm"
            className="ml-auto h-7 px-3 text-xs"
            disabled={!canPost}
            onClick={() => void submit()}
          >
            {posting ? (
              <Loader2 className="size-3 animate-spin motion-reduce:animate-none" />
            ) : null}
            Post
          </Button>
        </div>
      </div>
    </div>
  );
}
