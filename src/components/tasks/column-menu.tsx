"use client";

import { useRef } from "react";
import { Check, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { COLUMN_COLORS, columnColor } from "./column-colors";
import type { UiColumn } from "./board-types";

interface ColumnMenuProps {
  column: UiColumn;
  canDelete: boolean;
  onRename: () => void;
  onColor: (color: string) => void;
  onToggleDone: (isDone: boolean) => void;
  onDelete: () => void;
}

export function ColumnMenu({
  column,
  canDelete,
  onRename,
  onColor,
  onToggleDone,
  onDelete,
}: ColumnMenuProps) {
  // Radix returns focus to the trigger on close; skip that when the next
  // thing is the inline rename field.
  const skipRestoreFocus = useRef(false);
  const current = columnColor(column.color).toLowerCase();

  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          className="text-muted-foreground"
          aria-label={`Options for ${column.name} column`}
        >
          <MoreHorizontal className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-56"
        onCloseAutoFocus={(event) => {
          if (skipRestoreFocus.current) {
            event.preventDefault();
            skipRestoreFocus.current = false;
          }
        }}
      >
        <DropdownMenuItem
          onSelect={() => {
            skipRestoreFocus.current = true;
            onRename();
          }}
        >
          <Pencil /> Rename
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">
          Color
        </DropdownMenuLabel>
        <div role="group" aria-label="Column color" className="grid grid-cols-6 gap-1.5 px-2 pb-2">
          {COLUMN_COLORS.map((swatch) => (
            <DropdownMenuItem
              key={swatch.value}
              aria-label={swatch.name}
              title={swatch.name}
              onSelect={() => onColor(swatch.value)}
              style={{ backgroundColor: swatch.value }}
              className="size-6 justify-center rounded-full p-0 text-white focus:ring-2 focus:ring-foreground/60 focus:ring-offset-1 focus:ring-offset-popover focus:text-white"
            >
              {current === swatch.value.toLowerCase() ? (
                <Check className="size-3 text-white" strokeWidth={3} />
              ) : null}
            </DropdownMenuItem>
          ))}
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuCheckboxItem
          checked={column.isDone}
          onCheckedChange={(checked) => onToggleDone(checked === true)}
        >
          Completed lane
        </DropdownMenuCheckboxItem>
        {canDelete ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={onDelete}>
              <Trash2 /> Delete column…
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
