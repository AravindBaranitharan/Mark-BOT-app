"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { columnColor } from "./column-colors";
import type { UiColumn } from "./board-types";

interface DeleteColumnDialogProps {
  column: UiColumn | null;
  columns: UiColumn[];
  /** Resolves with an error message, or null on success */
  onConfirm: (columnId: string, moveTo?: string) => Promise<string | null>;
  onClose: () => void;
}

export function DeleteColumnDialog({
  column,
  columns,
  onConfirm,
  onClose,
}: DeleteColumnDialogProps) {
  return (
    <AlertDialog
      open={column != null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <AlertDialogContent className="sm:max-w-md">
        {column ? (
          <DeleteColumnBody
            key={column.id}
            column={column}
            columns={columns}
            onConfirm={onConfirm}
            onClose={onClose}
          />
        ) : null}
      </AlertDialogContent>
    </AlertDialog>
  );
}

function DeleteColumnBody({
  column,
  columns,
  onConfirm,
  onClose,
}: Omit<DeleteColumnDialogProps, "column"> & { column: UiColumn }) {
  const others = columns.filter((c) => c.id !== column.id);
  const index = columns.findIndex((c) => c.id === column.id);
  const defaultTarget = (columns[index - 1] ?? columns[index + 1])?.id ?? "";
  const [moveTo, setMoveTo] = useState(defaultTarget);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const count = column.tasks.length;

  const confirm = async () => {
    setBusy(true);
    setError(null);
    const message = await onConfirm(column.id, count > 0 ? moveTo : undefined);
    setBusy(false);
    if (message) setError(message);
    else onClose();
  };

  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle>Delete “{column.name}”?</AlertDialogTitle>
        <AlertDialogDescription>
          {count === 0
            ? "This column is empty. It will be removed from this client’s board."
            : `This column has ${count} ${count === 1 ? "task" : "tasks"}. Choose where they should go before it is removed.`}
        </AlertDialogDescription>
      </AlertDialogHeader>

      {count > 0 ? (
        <div className="space-y-1.5">
          <label
            htmlFor="move-tasks-to"
            className="text-xs font-medium text-muted-foreground"
          >
            Move tasks to
          </label>
          <Select value={moveTo} onValueChange={setMoveTo} disabled={busy}>
            <SelectTrigger id="move-tasks-to" className="w-full">
              <SelectValue placeholder="Choose a column" />
            </SelectTrigger>
            <SelectContent>
              {others.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  <span
                    aria-hidden
                    className="size-2 rounded-full"
                    style={{ backgroundColor: columnColor(c.color) }}
                  />
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <AlertDialogFooter>
        <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
        <Button
          variant="destructive"
          disabled={busy || (count > 0 && !moveTo)}
          onClick={() => void confirm()}
        >
          {busy ? <Loader2 className="animate-spin motion-reduce:animate-none" /> : null}
          Delete column
        </Button>
      </AlertDialogFooter>
    </>
  );
}
