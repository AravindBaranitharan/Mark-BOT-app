"use client";

import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MutableRefObject,
} from "react";
import { cn } from "@/lib/utils";
import type { BoardUser } from "@/lib/board/types";
import { UserAvatar } from "./assignee-avatar";
import {
  filterMentionUsers,
  findTrigger,
  insertMention,
  reconcile,
  type MentionDoc,
  type MentionTrigger,
} from "./mention-text";

export function roleLabel(role: string): string {
  const words = role.toLowerCase().replace(/_/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

interface Placement {
  left: number;
  width: number;
  top?: number;
  bottom?: number;
  above: boolean;
}

interface MentionTextareaProps {
  doc: MentionDoc;
  onDocChange: (doc: MentionDoc) => void;
  /** Who can be mentioned (the caller removes themselves) */
  users: BoardUser[];
  /** Runs for keys the suggestion list did not consume */
  onKeyDown?: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
  inputRef?: MutableRefObject<HTMLTextAreaElement | null>;
  /** Esc is used by the caller to cancel something, so keep the sheet open */
  escapeLocal?: boolean;
  className?: string;
  placeholder?: string;
  "aria-label": string;
  rows?: number;
}

/**
 * Textarea with @mention suggestions. The popup sits under the textarea (or
 * above it when there is no room) rather than at the caret: measuring a
 * caret inside an auto-growing textarea is fragile, and this never misaligns.
 */
export function MentionTextarea({
  doc,
  onDocChange,
  users,
  onKeyDown,
  inputRef,
  escapeLocal,
  className,
  placeholder,
  rows = 1,
  "aria-label": ariaLabel,
}: MentionTextareaProps) {
  const internalRef = useRef<HTMLTextAreaElement | null>(null);
  const ref = inputRef ?? internalRef;
  const [trigger, setTrigger] = useState<MentionTrigger | null>(null);
  const [dismissedAt, setDismissedAt] = useState<number | null>(null);
  const [active, setActive] = useState(0);
  const [placement, setPlacement] = useState<Placement | null>(null);
  const pendingCaret = useRef<number | null>(null);
  const lastKey = useRef("");
  const listId = useId();

  const candidates = useMemo(
    () => (trigger ? filterMentionUsers(users, trigger.query) : []),
    [trigger, users],
  );
  const open =
    trigger != null && candidates.length > 0 && trigger.at !== dismissedAt;
  const activeUser = candidates[Math.min(active, candidates.length - 1)];

  const refresh = (nextDoc: MentionDoc, caret: number) => {
    const next = findTrigger(nextDoc, caret);
    setTrigger(next);
    if (!next) {
      setDismissedAt(null);
      lastKey.current = "";
      return;
    }
    const key = `${next.at}:${next.query}`;
    if (key !== lastKey.current) {
      lastKey.current = key;
      setActive(0);
    }
  };

  // Put the caret after an inserted mention once React has rendered it
  useLayoutEffect(() => {
    const caret = pendingCaret.current;
    if (caret == null || !ref.current) return;
    pendingCaret.current = null;
    ref.current.setSelectionRange(caret, caret);
  }, [doc, ref]);

  // Anchor the popup to the textarea; flip above when space below is tight
  useLayoutEffect(() => {
    if (!open) {
      setPlacement(null);
      return;
    }
    const place = () => {
      const el = ref.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const width = Math.min(Math.max(rect.width, 240), 320);
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
      const above = window.innerHeight - rect.bottom < 230 && rect.top > 230;
      setPlacement(
        above
          ? { left, width, above, bottom: window.innerHeight - rect.top + 4 }
          : { left, width, above, top: rect.bottom + 4 },
      );
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    // The panel can be resized while the list is open
    const observer =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(place);
    if (ref.current) observer?.observe(ref.current);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, ref, doc.text]);

  useEffect(() => {
    setActive((i) => Math.min(i, Math.max(0, candidates.length - 1)));
  }, [candidates.length]);

  const choose = (user: BoardUser) => {
    if (!trigger || !ref.current) return;
    const caret = ref.current.selectionStart;
    const result = insertMention(doc, trigger, caret, user);
    pendingCaret.current = result.caret;
    setTrigger(null);
    setDismissedAt(null);
    lastKey.current = "";
    onDocChange(result.doc);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (open && activeUser) {
      const count = candidates.length;
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setActive((i) => (i + 1) % count);
        return;
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        setActive((i) => (i - 1 + count) % count);
        return;
      }
      if (
        event.key === "Tab" ||
        (event.key === "Enter" && !event.ctrlKey && !event.metaKey && !event.shiftKey)
      ) {
        event.preventDefault();
        choose(activeUser);
        return;
      }
      if (event.key === "Escape") {
        // Closes the list only: not the sheet, not an inline edit
        event.preventDefault();
        event.stopPropagation();
        if (trigger) setDismissedAt(trigger.at);
        return;
      }
    }
    onKeyDown?.(event);
  };

  return (
    <>
      <textarea
        ref={ref}
        value={doc.text}
        rows={rows}
        placeholder={placeholder}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open && activeUser ? `${listId}-${active}` : undefined}
        data-escape-local={open || escapeLocal || undefined}
        onChange={(event) => {
          const next = reconcile(doc, event.target.value);
          onDocChange(next);
          refresh(next, event.target.selectionStart);
        }}
        onSelect={(event) => {
          // Skip the select event that rides along with a not-yet-applied edit
          if (event.currentTarget.value === doc.text) {
            refresh(doc, event.currentTarget.selectionStart);
          }
        }}
        onBlur={() => setTrigger(null)}
        onKeyDown={handleKeyDown}
        className={className}
      />

      <span role="status" aria-live="polite" className="sr-only">
        {open && activeUser
          ? `${candidates.length} ${candidates.length === 1 ? "person" : "people"}. ${activeUser.name}, ${roleLabel(activeUser.role)}`
          : ""}
      </span>

      {open && placement ? (
        <div
          id={listId}
          role="listbox"
          aria-label="Mention a teammate"
          style={{
            position: "fixed",
            left: placement.left,
            width: placement.width,
            top: placement.top,
            bottom: placement.bottom,
          }}
          className={cn(
            "z-[60] rounded-md border bg-popover p-1 text-popover-foreground shadow-md animate-in fade-in-0 duration-100 ease-out motion-reduce:animate-none",
            placement.above ? "slide-in-from-bottom-1" : "slide-in-from-top-1",
          )}
        >
          {candidates.map((user, index) => (
            <div
              key={user.id}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === active}
              title={user.email}
              // mousedown (not click) so the textarea keeps focus
              onMouseDown={(event) => {
                event.preventDefault();
                choose(user);
              }}
              onMouseMove={() => setActive(index)}
              className={cn(
                "flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-sm",
                index === active && "bg-accent text-accent-foreground",
              )}
            >
              <UserAvatar user={user} />
              <span className="min-w-0 flex-1 truncate font-medium">{user.name}</span>
              <span className="shrink-0 text-xs text-muted-foreground">
                {roleLabel(user.role)}
              </span>
            </div>
          ))}
        </div>
      ) : null}
    </>
  );
}
