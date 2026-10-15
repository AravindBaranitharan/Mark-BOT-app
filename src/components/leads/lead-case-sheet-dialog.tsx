// Copy of components/clients/case-sheet-form-dialog.tsx that saves to the lead's case sheet
// endpoint (the client dialog has its URL fixed). Keep the two in step if the form changes.
"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { logger } from "@/lib/logger";
import {
  CASE_SHEET_SECTIONS,
  DEFAULT_MAX_LENGTH,
  buildCaseSheetSchema,
  isFieldVisible,
  type CaseSheetData,
  type CaseSheetField,
} from "@/lib/case-sheet/fields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

/** Radix Select cannot have an item with an empty-string value. */
const NOT_SET = "__not_set__";

type Draft = Record<string, string>;

interface SavedSheet {
  data: CaseSheetData;
}

interface LeadCaseSheetDialogProps {
  leadId: string;
  initialData: CaseSheetData;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: (sheet: SavedSheet) => void;
}

function toDraft(data: CaseSheetData): Draft {
  const draft: Draft = {};
  for (const section of CASE_SHEET_SECTIONS) {
    for (const field of section.fields) {
      const v = data[field.key];
      draft[field.key] = v === undefined || v === null ? "" : String(v);
    }
  }
  return draft;
}

const schema = buildCaseSheetSchema();

const INPUT_TYPE: Partial<Record<CaseSheetField["type"], string>> = {
  date: "date",
  email: "email",
  phone: "tel",
  url: "url",
  number: "number",
};

export function LeadCaseSheetDialog({
  leadId,
  initialData,
  open,
  onOpenChange,
  onSaved,
}: LeadCaseSheetDialogProps) {
  const initialDraft = useMemo(() => toDraft(initialData), [initialData]);
  const [draft, setDraft] = useState<Draft>(initialDraft);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const dirty = useMemo(
    () => Object.keys(draft).some((k) => draft[k] !== initialDraft[k]),
    [draft, initialDraft],
  );

  const setValue = (key: string, value: string) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const requestClose = (next: boolean) => {
    if (next) {
      onOpenChange(true);
      return;
    }
    if (saving) return;
    if (dirty) {
      setConfirmDiscard(true);
      return;
    }
    onOpenChange(false);
  };

  const handleSave = async () => {
    const parsed = schema.safeParse(draft);
    if (!parsed.success) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "");
        if (key && !fieldErrors[key]) fieldErrors[key] = issue.message;
      }
      setErrors(fieldErrors);
      toast.error("Please fix the highlighted fields");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch(`/api/leads/${leadId}/case-sheet`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        if (Array.isArray(json?.details)) {
          const fieldErrors: Record<string, string> = {};
          for (const d of json.details) {
            if (d?.field && !fieldErrors[d.field]) {
              fieldErrors[d.field] = d.message;
            }
          }
          setErrors(fieldErrors);
        }
        toast.error(json?.error || "Failed to save the case sheet");
        return;
      }
      toast.success("Case sheet saved");
      onSaved(json.data);
      onOpenChange(false);
    } catch (err) {
      logger.error("Failed to save case sheet:", err);
      toast.error("Failed to save the case sheet");
    } finally {
      setSaving(false);
    }
  };

  const renderControl = (field: CaseSheetField) => {
    const id = `lead-case-sheet-${field.key}`;
    const value = draft[field.key] ?? "";
    const error = errors[field.key];
    const errorId = error ? `${id}-error` : undefined;
    const maxLength = field.maxLength ?? DEFAULT_MAX_LENGTH[field.type];

    if (field.type === "select") {
      return (
        <Select
          value={value === "" ? NOT_SET : value}
          onValueChange={(v) => setValue(field.key, v === NOT_SET ? "" : v)}
          disabled={saving}
        >
          <SelectTrigger
            id={id}
            className="w-full"
            aria-invalid={!!error}
            aria-describedby={errorId}
          >
            <SelectValue placeholder="Not set" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NOT_SET}>Not set</SelectItem>
            {field.options?.map((option) => (
              <SelectItem key={option} value={option}>
                {option}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      );
    }

    if (field.type === "textarea") {
      return (
        <Textarea
          id={id}
          value={value}
          rows={3}
          maxLength={maxLength}
          placeholder={field.placeholder}
          onChange={(e) => setValue(field.key, e.target.value)}
          disabled={saving}
          aria-invalid={!!error}
          aria-describedby={errorId}
        />
      );
    }

    if (field.type === "number") {
      return (
        <div className="relative">
          {field.prefix && (
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
              {field.prefix}
            </span>
          )}
          <Input
            id={id}
            type="number"
            inputMode="decimal"
            min={0}
            step="0.01"
            value={value}
            placeholder={field.placeholder}
            onChange={(e) => setValue(field.key, e.target.value)}
            disabled={saving}
            className={field.prefix ? "pl-7" : undefined}
            aria-invalid={!!error}
            aria-describedby={errorId}
          />
        </div>
      );
    }

    return (
      <Input
        id={id}
        type={INPUT_TYPE[field.type] ?? "text"}
        value={value}
        maxLength={field.type === "date" ? undefined : maxLength}
        placeholder={field.placeholder}
        onChange={(e) => setValue(field.key, e.target.value)}
        disabled={saving}
        aria-invalid={!!error}
        aria-describedby={errorId}
      />
    );
  };

  return (
    <>
      <Dialog open={open} onOpenChange={requestClose}>
        <DialogContent className="flex max-h-[90vh] flex-col gap-0 p-0 sm:max-w-4xl">
          <DialogHeader className="border-b px-6 py-4 pr-14">
            <DialogTitle>Sales Case Sheet</DialogTitle>
            <DialogDescription>
              Fill in what you know. You can save a partly completed sheet and
              come back to it later.
            </DialogDescription>
          </DialogHeader>

          <div className="flex-1 space-y-6 overflow-y-auto px-6 py-4">
            {CASE_SHEET_SECTIONS.map((section) => (
              <fieldset
                key={section.id}
                className="rounded-lg border p-4"
                disabled={saving}
              >
                <legend className="px-2 text-sm font-semibold">
                  {section.title}
                </legend>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {section.fields
                    .filter((f) => isFieldVisible(f, draft))
                    .map((field) => (
                      <div
                        key={field.key}
                        className={`space-y-1.5 ${
                          field.type === "textarea" ? "md:col-span-2" : ""
                        }`}
                      >
                        <Label htmlFor={`lead-case-sheet-${field.key}`}>
                          {field.label}
                        </Label>
                        {renderControl(field)}
                        {errors[field.key] && (
                          <p
                            id={`lead-case-sheet-${field.key}-error`}
                            className="text-xs text-destructive"
                          >
                            {errors[field.key]}
                          </p>
                        )}
                      </div>
                    ))}
                </div>
              </fieldset>
            ))}
          </div>

          <DialogFooter className="border-t px-6 py-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => requestClose(false)}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={handleSave}
              disabled={saving || !dirty}
            >
              {saving ? "Saving..." : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmDiscard} onOpenChange={setConfirmDiscard}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Discard unsaved changes?</AlertDialogTitle>
            <AlertDialogDescription>
              You have changes to this case sheet that have not been saved.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep editing</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirmDiscard(false);
                onOpenChange(false);
              }}
            >
              Discard
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
