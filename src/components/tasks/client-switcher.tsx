"use client";

import { Fragment, useEffect, useId, useMemo, useRef, useState } from "react";
import { Check, ChevronsUpDown, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { BoardClientOption, BoardTeamOption } from "@/lib/board/types";
import { buildClientGroups, flattenGroups } from "./client-groups";

interface ClientSwitcherProps {
  clients: BoardClientOption[];
  /** Teams the user belongs to (listed even when they have no clients) */
  myTeams: BoardTeamOption[];
  selectedId: string | null;
  /** Live open-task count for the selected client (overrides the fetched one) */
  selectedOpenTasks?: number;
  onSelect: (clientId: string) => void;
}

export function ClientSwitcher({
  clients,
  myTeams,
  selectedId,
  selectedOpenTasks,
  onSelect,
}: ClientSwitcherProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  const selected = clients.find((c) => c.id === selectedId) ?? null;
  const searching = query.trim() !== "";

  const groups = useMemo(() => {
    const all = buildClientGroups(clients, myTeams);
    const q = query.trim().toLowerCase();
    if (!q) return all;
    // While searching: matching clients only, and no empty groups
    return all
      .map((group) => ({
        ...group,
        clients: group.clients.filter(
          (c) =>
            c.name.toLowerCase().includes(q) ||
            (c.company ?? "").toLowerCase().includes(q),
        ),
      }))
      .filter((group) => group.clients.length > 0);
  }, [clients, myTeams, query]);

  // Selectable rows in display order (headings and empty rows are skipped)
  const flat = useMemo(() => flattenGroups(groups), [groups]);

  // Start from the selected client each time the popover opens
  useEffect(() => {
    if (!open) return;
    setQuery("");
    const all = flattenGroups(buildClientGroups(clients, myTeams));
    setActiveIndex(Math.max(0, all.findIndex((c) => c.id === selectedId)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    setActiveIndex((i) => Math.min(i, Math.max(0, flat.length - 1)));
  }, [flat.length]);

  useEffect(() => {
    if (!open) return;
    listRef.current
      ?.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, open]);

  const choose = (client: BoardClientOption) => {
    setOpen(false);
    if (client.id !== selectedId) onSelect(client.id);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    const last = flat.length - 1;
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
        if (flat[activeIndex]) choose(flat[activeIndex]);
        break;
    }
  };

  // Trigger label: the client, else the user's team(s), else a prompt
  const label =
    selected?.name ??
    (myTeams.length > 0 ? myTeams.map((t) => t.name).join(", ") : "Select a client");

  let rowIndex = -1;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          aria-label={
            selected ? `Client: ${selected.name}. Switch client` : `${label}. Choose a client`
          }
          className="h-9 w-full min-w-0 justify-between gap-2 px-3 sm:w-64"
        >
          <span className="flex min-w-0 items-baseline gap-1.5">
            <span
              className={cn(
                "truncate font-medium",
                !selected && "text-muted-foreground",
              )}
            >
              {label}
            </span>
            {selected?.company ? (
              <span className="hidden truncate text-xs font-normal text-muted-foreground sm:inline">
                {selected.company}
              </span>
            ) : null}
          </span>
          <ChevronsUpDown className="size-4 opacity-50" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-[min(22rem,calc(100vw-2rem))] p-0"
      >
        <div className="flex items-center gap-2 border-b border-border px-3">
          <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Search clients…"
            role="combobox"
            aria-expanded
            aria-controls={listId}
            aria-activedescendant={
              flat[activeIndex] ? `${listId}-${activeIndex}` : undefined
            }
            aria-label="Search clients"
            autoComplete="off"
            className="h-10 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
        </div>
        <div
          ref={listRef}
          id={listId}
          role="listbox"
          aria-label="Clients"
          className="max-h-80 overflow-y-auto p-1"
        >
          {groups.length === 0 ? (
            <p className="px-3 py-6 text-center text-sm text-muted-foreground">
              {searching
                ? `No clients match “${query.trim()}”`
                : "No clients yet"}
            </p>
          ) : (
            groups.map((group) => (
              <div
                key={group.key}
                role="group"
                aria-labelledby={`${listId}-${group.key}`}
                className="pb-1"
              >
                <div
                  id={`${listId}-${group.key}`}
                  className="flex items-baseline gap-1.5 px-2 pt-2 pb-1 text-xs font-semibold text-muted-foreground"
                >
                  <span className="truncate">{group.label}</span>
                  {group.team ? (
                    <span className="font-normal tabular-nums">
                      · {group.team.clientCount}
                    </span>
                  ) : null}
                </div>

                {group.clients.length === 0 && !searching ? (
                  <div
                    role="option"
                    aria-disabled="true"
                    aria-selected={false}
                    className="px-2 py-1.5 pl-8 text-sm text-muted-foreground italic"
                  >
                    No clients in {group.label} yet
                  </div>
                ) : null}

                {group.clients.map((client) => {
                  rowIndex += 1;
                  const index = rowIndex;
                  const isSelected = client.id === selectedId;
                  const openTasks =
                    isSelected && selectedOpenTasks !== undefined
                      ? selectedOpenTasks
                      : client.openTasks;
                  return (
                    <Fragment key={client.id}>
                      <div
                        id={`${listId}-${index}`}
                        data-index={index}
                        role="option"
                        aria-selected={isSelected}
                        onMouseMove={() => setActiveIndex(index)}
                        onClick={() => choose(client)}
                        className={cn(
                          "flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm",
                          index === activeIndex &&
                            "bg-accent text-accent-foreground",
                        )}
                      >
                        <Check
                          className={cn(
                            "size-4 shrink-0",
                            isSelected ? "opacity-100" : "opacity-0",
                          )}
                          aria-hidden
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">
                            {client.name}
                          </span>
                          {client.company ? (
                            <span className="block truncate text-xs text-muted-foreground">
                              {client.company}
                            </span>
                          ) : null}
                        </span>
                        <span
                          className="shrink-0 rounded-full bg-muted px-1.5 text-xs leading-5 font-medium text-muted-foreground tabular-nums"
                          aria-label={`${openTasks} open ${openTasks === 1 ? "task" : "tasks"}`}
                        >
                          {openTasks}
                        </span>
                      </div>
                    </Fragment>
                  );
                })}
              </div>
            ))
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
