"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Check, Clapperboard, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { BoardShootRef } from "@/lib/board/types";
import {
  MAX_TAGGED_SHOOTS,
  formatShootDate,
  isInactiveShoot,
  shootStatusClasses,
  truncateText,
} from "./shoot-utils";

interface ShootsFieldProps {
  /** Everything selectable, including the task's own shoots */
  options: BoardShootRef[];
  selectedIds: string[];
  onChange: (shootIds: string[]) => void;
}

/** Multi-select of the client's shoots: removable chips + a searchable list. */
export function ShootsField({ options, selectedIds, onChange }: ShootsFieldProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  const selected = useMemo(
    () =>
      selectedIds
        .map((id) => options.find((s) => s.id === id))
        .filter((s): s is BoardShootRef => s != null),
    [options, selectedIds],
  );
  const atLimit = selectedIds.length >= MAX_TAGGED_SHOOTS;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        formatShootDate(s.date).toLowerCase().includes(q),
    );
  }, [options, query]);

  useEffect(() => {
    if (open) {
      setQuery("");
      setActiveIndex(0);
    }
  }, [open]);

  useEffect(() => {
    setActiveIndex((i) => Math.min(i, Math.max(0, filtered.length - 1)));
  }, [filtered.length]);

  useEffect(() => {
    if (!open) return;
    listRef.current
      ?.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, open]);

  const toggle = (shoot: BoardShootRef) => {
    if (selectedIds.includes(shoot.id)) {
      onChange(selectedIds.filter((id) => id !== shoot.id));
    } else if (!atLimit) {
      onChange([...selectedIds, shoot.id]);
    }
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    const last = filtered.length - 1;
    const active = filtered[activeIndex];
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        setActiveIndex((i) => (i >= last ? 0 : i + 1));
        break;
      case "ArrowUp":
        event.preventDefault();
        setActiveIndex((i) => (i <= 0 ? Math.max(0, last) : i - 1));
        break;
      case "Home":
        event.preventDefault();
        setActiveIndex(0);
        break;
      case "End":
        event.preventDefault();
        setActiveIndex(Math.max(0, last));
        break;
      case "Enter":
        event.preventDefault();
        if (active) toggle(active);
        break;
      case " ":
        // Space toggles, but only while it can't be part of a search
        if (query === "" && active) {
          event.preventDefault();
          toggle(active);
        }
        break;
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5 px-2 py-1">
      {selected.map((shoot) => (
        <span
          key={shoot.id}
          className={cn(
            "inline-flex h-7 max-w-full items-center gap-1 rounded-md bg-muted pr-0.5 pl-2 text-xs text-foreground",
            isInactiveShoot(shoot) && "text-muted-foreground",
          )}
          title={`${shoot.title} · ${formatShootDate(shoot.date)}`}
        >
          <Clapperboard className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
          <span className="truncate">{truncateText(shoot.title, 28)}</span>
          <button
            type="button"
            aria-label={`Remove shoot ${shoot.title}`}
            onClick={() => onChange(selectedIds.filter((id) => id !== shoot.id))}
            className="flex size-6 shrink-0 items-center justify-center rounded text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/60"
          >
            <X className="size-3.5" />
          </button>
        </span>
      ))}

      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            id="task-shoots"
            variant="ghost"
            size="sm"
            className="h-7 gap-1 px-2 text-xs font-normal text-muted-foreground hover:text-foreground"
            aria-label={selected.length > 0 ? "Tag more shoots" : "Tag shoots"}
          >
            <Plus className="size-3.5" aria-hidden />
            {selected.length === 0 ? "Tag shoots" : "Add"}
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className="w-[min(22rem,calc(100vw-2rem))] p-0"
        >
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Search shoots…"
            aria-label="Search shoots"
            aria-controls={listId}
            aria-activedescendant={
              filtered[activeIndex] ? `${listId}-${activeIndex}` : undefined
            }
            data-escape-local
            autoComplete="off"
            className="h-10 w-full border-b border-border bg-transparent px-3 text-sm outline-none placeholder:text-muted-foreground"
          />
          <div
            ref={listRef}
            id={listId}
            role="listbox"
            aria-multiselectable
            aria-label="Shoots"
            className="max-h-64 overflow-y-auto p-1"
          >
            {options.length === 0 ? (
              <p className="px-3 py-6 text-center text-sm text-muted-foreground">
                No shoots for this client yet
              </p>
            ) : filtered.length === 0 ? (
              <p className="px-3 py-6 text-center text-sm text-muted-foreground">
                No shoots match “{query.trim()}”
              </p>
            ) : (
              filtered.map((shoot, index) => {
                const isSelected = selectedIds.includes(shoot.id);
                const disabled = atLimit && !isSelected;
                return (
                  <div
                    key={shoot.id}
                    id={`${listId}-${index}`}
                    data-index={index}
                    role="option"
                    aria-selected={isSelected}
                    aria-disabled={disabled || undefined}
                    onMouseMove={() => setActiveIndex(index)}
                    onClick={() => toggle(shoot)}
                    className={cn(
                      "flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-2 text-sm",
                      index === activeIndex && "bg-accent text-accent-foreground",
                      disabled && "cursor-not-allowed opacity-50",
                      isInactiveShoot(shoot) && !isSelected && "text-muted-foreground",
                    )}
                  >
                    <span
                      aria-hidden
                      className={cn(
                        "flex size-4 shrink-0 items-center justify-center rounded-[4px] border border-input",
                        isSelected && "border-primary bg-primary text-primary-foreground",
                      )}
                    >
                      {isSelected ? <Check className="size-3" strokeWidth={3} /> : null}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{shoot.title}</span>
                      <span className="block text-xs text-muted-foreground">
                        {formatShootDate(shoot.date)}
                      </span>
                    </span>
                    <span
                      className={cn(
                        "shrink-0 rounded border px-1.5 text-[11px] leading-[18px] font-medium capitalize",
                        shootStatusClasses(shoot.status),
                      )}
                    >
                      {shoot.status}
                    </span>
                  </div>
                );
              })
            )}
          </div>
          {atLimit ? (
            <p className="border-t border-border px-3 py-2 text-xs text-muted-foreground">
              You can tag up to {MAX_TAGGED_SHOOTS} shoots on a task.
            </p>
          ) : null}
        </PopoverContent>
      </Popover>
    </div>
  );
}
