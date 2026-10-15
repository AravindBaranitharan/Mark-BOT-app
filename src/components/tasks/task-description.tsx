"use client";

import { useEffect, useRef, useState } from "react";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { ExpandableText } from "./expandable-text";

/** Longer than this (or more line breaks than MAX_BREAKS) shows as a preview */
const MAX_CHARS = 450;
const MAX_BREAKS = 7;

export function isLongText(value: string): boolean {
  return (
    value.length > MAX_CHARS ||
    (value.match(/\n/g)?.length ?? 0) > MAX_BREAKS
  );
}

interface TaskDescriptionProps {
  value: string;
  onChange: (value: string) => void;
  /** Called when the textarea loses focus (saves, same as before) */
  onCommit: () => void;
  /** View-only: always the read-only text, no editing */
  readOnly?: boolean;
}

/**
 * Short descriptions stay an always-editable textarea. A long one shows as a
 * read-only, expandable preview until the user edits it (Edit button or a
 * click on the text), so a big paste doesn't dominate the panel.
 */
export function TaskDescription({
  value,
  onChange,
  onCommit,
  readOnly,
}: TaskDescriptionProps) {
  const [editing, setEditing] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const enteredFromPreview = useRef(false);

  const preview = readOnly || (isLongText(value) && !editing);

  // Entering from the preview: focus with the caret at the end
  useEffect(() => {
    if (!editing || !enteredFromPreview.current) return;
    enteredFromPreview.current = false;
    const el = inputRef.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
    el.scrollTop = el.scrollHeight;
  }, [editing]);

  const startEditing = () => {
    enteredFromPreview.current = true;
    setEditing(true);
  };

  return (
    <div className="space-y-1.5">
      <div className="flex h-6 items-center justify-between">
        <label
          htmlFor="task-description"
          className="text-xs font-medium text-muted-foreground"
        >
          Description
        </label>
        {preview && !readOnly ? (
          <Button
            variant="ghost"
            size="sm"
            className="-mr-1 h-6 gap-1 px-1.5 text-xs text-muted-foreground"
            onClick={startEditing}
          >
            <Pencil className="size-3" /> Edit
          </Button>
        ) : null}
      </div>

      {preview ? (
        <div
          id="task-description"
          onClick={() => {
            if (readOnly) return;
            // Selecting text to copy shouldn't flip into edit mode
            if (!window.getSelection()?.toString()) startEditing();
          }}
          className={cn(
            "rounded-md border border-transparent px-2.5 py-1.5 transition-colors duration-100",
            !readOnly && "cursor-text hover:bg-muted/50",
          )}
        >
          {value.trim() ? (
            <ExpandableText
              lines={8}
              className="text-sm leading-relaxed whitespace-pre-wrap text-foreground"
            >
              {value}
            </ExpandableText>
          ) : (
            <p className="text-sm text-muted-foreground">No description</p>
          )}
        </div>
      ) : (
        <Textarea
          ref={inputRef}
          id="task-description"
          value={value}
          maxLength={5000}
          placeholder="Add more detail, links or acceptance notes…"
          onChange={(event) => onChange(event.target.value)}
          onFocus={() => setEditing(true)}
          onBlur={() => {
            setEditing(false);
            onCommit();
          }}
          // About 12 rows, then the textarea scrolls instead of growing
          className="max-h-[17rem] min-h-36 resize-none overflow-y-auto text-sm leading-relaxed md:text-sm"
        />
      )}
    </div>
  );
}
