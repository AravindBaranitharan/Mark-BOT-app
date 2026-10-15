"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DEFAULT_TOPIC_STATUS,
  MAX_TOPIC_TYPE,
  TOPIC_STATUSES,
  type TopicPerson,
  type TopicStatus,
} from "@/lib/client-topics/constants";

export interface ClientTopicRow {
  id: string;
  month: string;
  name: string;
  description: string | null;
  status: string;
  type: string | null;
  // Production-flow progress, present on rows loaded from the list endpoint
  scriptStatus?: string;
  scriptWriter?: TopicPerson | null;
  hasScript?: boolean;
  shootId?: string | null;
  reelCount?: number;
}

const NO_TYPE = "__none__";
const NEW_TYPE = "__new__";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  clientId: string;
  month: string;
  types: string[];
  /** When set, the dialog edits this topic instead of creating one. */
  topic?: ClientTopicRow | null;
  onSaved: () => void;
}

export function TopicFormDialog({
  open,
  onOpenChange,
  clientId,
  month,
  types,
  topic,
  onSaved,
}: Props) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState<TopicStatus>(DEFAULT_TOPIC_STATUS);
  const [typeChoice, setTypeChoice] = useState<string>(NO_TYPE);
  const [newType, setNewType] = useState("");
  const [saving, setSaving] = useState(false);
  // Read when the dialog opens; if the list of types arrives later it must not wipe what's typed
  const typesRef = useRef(types);
  typesRef.current = types;

  // Reset the form each time the dialog opens
  useEffect(() => {
    if (!open) return;
    setName(topic?.name ?? "");
    setDescription(topic?.description ?? "");
    setStatus((topic?.status as TopicStatus) ?? DEFAULT_TOPIC_STATUS);
    setNewType("");
    // With no types yet, go straight to the text box
    setTypeChoice(topic?.type ?? (typesRef.current.length === 0 ? NEW_TYPE : NO_TYPE));
  }, [open, topic]);

  // An existing type that is no longer in the list (e.g. editing) still needs an option
  const typeOptions =
    topic?.type && !types.includes(topic.type) ? [topic.type, ...types] : types;
  const typingNewType = typeChoice === NEW_TYPE;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      toast.error("Topic name is required");
      return;
    }

    let type: string | null = null;
    if (typingNewType) type = newType.trim() || null;
    else if (typeChoice !== NO_TYPE) type = typeChoice;

    setSaving(true);
    try {
      const res = await fetch(
        topic
          ? `/api/clients/${clientId}/topics/${topic.id}`
          : `/api/clients/${clientId}/topics`,
        {
          method: topic ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...(topic ? {} : { month }),
            name: trimmedName,
            description: description.trim() || null,
            status,
            type,
          }),
        },
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        toast.error(json.error || "Failed to save topic");
        return;
      }
      toast.success(topic ? "Topic updated" : "Topic added");
      onOpenChange(false);
      onSaved();
    } catch {
      toast.error("Failed to save topic");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={handleSubmit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{topic ? "Edit topic" : "Add topic"}</DialogTitle>
            <DialogDescription>
              {topic
                ? "Update the details of this topic."
                : "Create a single topic for the selected month."}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2">
            <Label htmlFor="topic-name">Name</Label>
            <Input
              id="topic-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. 5 myths about hair transplants"
              autoFocus
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="topic-description">Description</Label>
            <Textarea
              id="topic-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Angle, key points, references…"
              rows={4}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Status</Label>
              <Select value={status} onValueChange={(v) => setStatus(v as TopicStatus)}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TOPIC_STATUSES.map((s) => (
                    <SelectItem key={s.value} value={s.value}>
                      {s.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Type</Label>
              {types.length > 0 || topic?.type ? (
                <Select value={typeChoice} onValueChange={setTypeChoice}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NO_TYPE}>No type</SelectItem>
                    {typeOptions.map((t) => (
                      <SelectItem key={t} value={t}>
                        {t}
                      </SelectItem>
                    ))}
                    <SelectItem value={NEW_TYPE}>+ Add new type…</SelectItem>
                  </SelectContent>
                </Select>
              ) : null}
              {typingNewType && (
                <Input
                  value={newType}
                  onChange={(e) => setNewType(e.target.value)}
                  placeholder="Type name, e.g. Educational"
                  maxLength={MAX_TOPIC_TYPE}
                />
              )}
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving…" : topic ? "Save changes" : "Add topic"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
