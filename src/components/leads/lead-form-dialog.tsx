"use client";

import { useState } from "react";
import { toast } from "sonner";
import { logger } from "@/lib/logger";
import { LEAD_SOURCES, createLeadSchema } from "@/lib/leads/constants";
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

/** Radix Select cannot have an item with an empty-string value. */
const NOT_SET = "__not_set__";

export interface LeadFormValues {
  name: string;
  contactName: string;
  email: string;
  phone: string;
  source: string;
  notes: string;
}

export interface LeadFormLead {
  id: string;
  name: string;
  contactName: string | null;
  email: string | null;
  phone: string | null;
  source: string | null;
  notes: string | null;
}

interface LeadFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** When set the dialog edits this lead, otherwise it creates a new one. */
  lead?: LeadFormLead;
  onSaved: () => void;
}

function toValues(lead?: LeadFormLead): LeadFormValues {
  return {
    name: lead?.name ?? "",
    contactName: lead?.contactName ?? "",
    email: lead?.email ?? "",
    phone: lead?.phone ?? "",
    source: lead?.source ?? "",
    notes: lead?.notes ?? "",
  };
}

export function LeadFormDialog({ open, onOpenChange, lead, onSaved }: LeadFormDialogProps) {
  const [values, setValues] = useState<LeadFormValues>(() => toValues(lead));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const setValue = (key: keyof LeadFormValues, value: string) => {
    setValues((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const handleSave = async () => {
    const parsed = createLeadSchema.safeParse(values);
    if (!parsed.success) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "");
        if (key && !fieldErrors[key]) fieldErrors[key] = issue.message;
      }
      setErrors(fieldErrors);
      return;
    }

    setSaving(true);
    try {
      const res = await fetch(lead ? `/api/leads/${lead.id}` : "/api/leads", {
        method: lead ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        toast.error(json?.details || json?.error || "Failed to save the lead");
        return;
      }
      toast.success(lead ? "Lead updated" : "Lead added");
      onSaved();
      onOpenChange(false);
    } catch (err) {
      logger.error("Failed to save lead:", err);
      toast.error("Failed to save the lead");
    } finally {
      setSaving(false);
    }
  };

  const field = (
    key: keyof LeadFormValues,
    label: string,
    props: { type?: string; required?: boolean; placeholder?: string } = {},
  ) => (
    <div className="space-y-1.5">
      <Label htmlFor={`lead-${key}`}>
        {label} {props.required && <span className="text-destructive">*</span>}
      </Label>
      <Input
        id={`lead-${key}`}
        type={props.type ?? "text"}
        value={values[key]}
        placeholder={props.placeholder}
        onChange={(e) => setValue(key, e.target.value)}
        disabled={saving}
        aria-invalid={!!errors[key]}
      />
      {errors[key] && <p className="text-xs text-destructive">{errors[key]}</p>}
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={(next) => !saving && onOpenChange(next)}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{lead ? "Edit lead" : "New lead"}</DialogTitle>
          <DialogDescription>
            {lead
              ? "Update the lead's contact details."
              : "Add a prospect you are pitching. You can fill in the case sheet afterwards."}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {field("name", "Business / brand name", { required: true })}
          {field("contactName", "Contact person")}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {field("email", "Email", { type: "email" })}
            {field("phone", "Phone", { type: "tel" })}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="lead-source">Source</Label>
            <Select
              value={values.source === "" ? NOT_SET : values.source}
              onValueChange={(v) => setValue("source", v === NOT_SET ? "" : v)}
              disabled={saving}
            >
              <SelectTrigger id="lead-source" className="w-full">
                <SelectValue placeholder="Not set" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NOT_SET}>Not set</SelectItem>
                {LEAD_SOURCES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {s}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="lead-notes">Notes</Label>
            <Textarea
              id="lead-notes"
              rows={3}
              value={values.notes}
              onChange={(e) => setValue("notes", e.target.value)}
              disabled={saving}
            />
            {errors.notes && <p className="text-xs text-destructive">{errors.notes}</p>}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={saving}>
            {saving ? "Saving..." : lead ? "Save" : "Add lead"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
