"use client";

import { useEffect, useRef, useState } from "react";
import { Plus } from "lucide-react";
import { Input } from "@/components/ui/input";

interface AddColumnProps {
  onAdd: (name: string) => Promise<boolean>;
}

/** Dashed ghost column at the end of the board (Team Lead and above). */
export function AddColumn({ onAdd }: AddColumnProps) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const addButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (open) {
      inputRef.current?.focus();
      inputRef.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  }, [open]);

  const close = (restoreFocus: boolean) => {
    setOpen(false);
    setName("");
    if (restoreFocus) requestAnimationFrame(() => addButtonRef.current?.focus());
  };

  const submit = async () => {
    const trimmed = name.trim();
    if (!trimmed || saving) return;
    setSaving(true);
    const ok = await onAdd(trimmed);
    setSaving(false);
    if (ok) close(false);
    else inputRef.current?.focus();
  };

  return (
    <div className="h-full w-80 min-w-[300px] max-w-[340px] shrink-0 basis-80 self-start">
      {open ? (
        <div className="rounded-[14px] border border-dashed border-border bg-muted/20 p-2">
          <Input
            ref={inputRef}
            value={name}
            maxLength={40}
            disabled={saving}
            placeholder="Column name"
            aria-label="New column name"
            className="h-9 bg-card text-sm md:text-sm dark:bg-card"
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return;
              if (event.key === "Enter") {
                event.preventDefault();
                void submit();
              } else if (event.key === "Escape") {
                event.preventDefault();
                close(true);
              }
            }}
            onBlur={() => {
              if (!name.trim() && !saving) close(false);
            }}
          />
          <p className="mt-1 px-0.5 text-xs text-muted-foreground">
            Enter to add · Esc to cancel
          </p>
        </div>
      ) : (
        <button
          ref={addButtonRef}
          type="button"
          onClick={() => setOpen(true)}
          className="flex h-12 w-full items-center justify-center gap-1.5 rounded-[14px] border border-dashed border-border text-sm font-medium text-muted-foreground transition-colors duration-100 outline-none hover:bg-muted/50 hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/60"
        >
          <Plus className="size-4" aria-hidden />
          Add column
        </button>
      )}
    </div>
  );
}
