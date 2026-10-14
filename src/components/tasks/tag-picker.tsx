"use client";

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ComponentType,
} from "react";
import { Check, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { truncateText } from "./shoot-utils";

export const MAX_TAGS = 10;

export interface TagItem {
  id: string;
  title: string;
  /** Muted second line (usually a formatted date) */
  meta: string | null;
  /** Searched in addition to the title */
  searchText: string;
  badge: { label: string; className?: string } | null;
  /** Dimmed (cancelled, postponed, ...) */
  inactive?: boolean;
}

interface TagPickerProps {
  id: string;
  items: TagItem[];
  selectedIds: string[];
  onChange: (ids: string[]) => void;
  disabled?: boolean;
  Icon: ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  /** "shoot" / "reel" */
  noun: string;
  emptyText: string;
}

/**
 * Multi-select of tags for a task: removable chips plus a searchable list.
 * Shared by the Shoots and Reels fields.
 */
export function TagPicker({
  id,
  items,
  selectedIds,
  onChange,
  disabled,
  Icon,
  noun,
  emptyText,
}: TagPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  const selected = useMemo(
    () =>
      selectedIds
        .map((tagId) => items.find((item) => item.id === tagId))
        .filter((item): item is TagItem => item != null),
    [items, selectedIds],
  );
  const atLimit = selectedIds.length >= MAX_TAGS;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.searchText.toLowerCase().includes(q),
    );
  }, [items, query]);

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

  const toggle = (item: TagItem) => {
    if (disabled) return;
    if (selectedIds.includes(item.id)) {
      onChange(selectedIds.filter((tagId) => tagId !== item.id));
    } else if (!atLimit) {
      onChange([...selectedIds, item.id]);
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
      {selected.map((item) => (
        <span
          key={item.id}
          className={cn(
            "inline-flex h-7 max-w-full items-center gap-1 rounded-md bg-muted pl-2 text-xs text-foreground",
            item.inactive && "text-muted-foreground",
            disabled ? "pr-2" : "pr-0.5",
          )}
          title={item.meta ? `${item.title} · ${item.meta}` : item.title}
        >
          <Icon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
          <span className="truncate">{truncateText(item.title, 28)}</span>
          {disabled ? null : (
            <button
              type="button"
              aria-label={`Remove ${noun} ${item.title}`}
              onClick={() =>
                onChange(selectedIds.filter((tagId) => tagId !== item.id))
              }
              className="flex size-6 shrink-0 items-center justify-center rounded text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/60"
            >
              <X className="size-3.5" />
            </button>
          )}
        </span>
      ))}

      {disabled && selected.length === 0 ? (
        <span className="text-sm text-muted-foreground">None</span>
      ) : null}

      {disabled ? null : (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <Button
              id={id}
              variant="ghost"
              size="sm"
              className="h-7 gap-1 px-2 text-xs font-normal text-muted-foreground hover:text-foreground"
              aria-label={
                selected.length > 0 ? `Tag more ${noun}s` : `Tag ${noun}s`
              }
            >
              <Plus className="size-3.5" aria-hidden />
              {selected.length === 0 ? `Tag ${noun}s` : "Add"}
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
              placeholder={`Search ${noun}s…`}
              aria-label={`Search ${noun}s`}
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
              aria-label={`${noun[0].toUpperCase()}${noun.slice(1)}s`}
              className="max-h-64 overflow-y-auto p-1"
            >
              {items.length === 0 ? (
                <p className="px-3 py-6 text-center text-sm text-muted-foreground">
                  {emptyText}
                </p>
              ) : filtered.length === 0 ? (
                <p className="px-3 py-6 text-center text-sm text-muted-foreground">
                  No {noun}s match “{query.trim()}”
                </p>
              ) : (
                filtered.map((item, index) => {
                  const isSelected = selectedIds.includes(item.id);
                  const blocked = atLimit && !isSelected;
                  return (
                    <div
                      key={item.id}
                      id={`${listId}-${index}`}
                      data-index={index}
                      role="option"
                      aria-selected={isSelected}
                      aria-disabled={blocked || undefined}
                      onMouseMove={() => setActiveIndex(index)}
                      onClick={() => toggle(item)}
                      className={cn(
                        "flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-2 text-sm",
                        index === activeIndex && "bg-accent text-accent-foreground",
                        blocked && "cursor-not-allowed opacity-50",
                        item.inactive && !isSelected && "text-muted-foreground",
                      )}
                    >
                      <span
                        aria-hidden
                        className={cn(
                          "flex size-4 shrink-0 items-center justify-center rounded-[4px] border border-input",
                          isSelected &&
                            "border-primary bg-primary text-primary-foreground",
                        )}
                      >
                        {isSelected ? (
                          <Check className="size-3" strokeWidth={3} />
                        ) : null}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">
                          {item.title}
                        </span>
                        {item.meta ? (
                          <span className="block text-xs text-muted-foreground">
                            {item.meta}
                          </span>
                        ) : null}
                      </span>
                      {item.badge ? (
                        <span
                          className={cn(
                            "shrink-0 rounded px-1.5 text-[11px] leading-[18px] capitalize",
                            item.badge.className ?? "bg-muted text-muted-foreground",
                          )}
                        >
                          {item.badge.label}
                        </span>
                      ) : null}
                    </div>
                  );
                })
              )}
            </div>
            {atLimit ? (
              <p className="border-t border-border px-3 py-2 text-xs text-muted-foreground">
                You can tag up to {MAX_TAGS} {noun}s on a task.
              </p>
            ) : null}
          </PopoverContent>
        </Popover>
      )}
    </div>
  );
}
