"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ArrowRight, ClipboardPaste, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  MAX_SCRIPT_LENGTH,
  SCRIPT_STATUSES,
  WRITER_EDITABLE_SCRIPT_STATUSES,
  WRITER_SCRIPT_STATUSES,
  getTopicStatus,
} from "@/lib/client-topics/constants";
import { StepLayout } from "./step-layout";
import { ScriptWriterSelect } from "../script-writer-select";
import { useClientTeamMembers } from "../use-client-team-members";
import type { FlowTopic, PatchTopic } from "./types";

interface Props {
  topic: FlowTopic;
  /** Manager: may also change the script writer and any script status. */
  canEdit: boolean;
  /** May write the script: a manager, or the topic's assigned script writer. */
  canWrite: boolean;
  onPatch: PatchTopic;
  onNext: () => void;
  /** Reports whether there is unsaved script text, so the page can warn before leaving. */
  onDirtyChange?: (dirty: boolean) => void;
}

const countWords = (text: string) => (text.trim() ? text.trim().split(/\s+/).length : 0);

export function ScriptStep({
  topic,
  canEdit,
  canWrite: canWriteRole,
  onPatch,
  onNext,
  onDirtyChange,
}: Props) {
  // A writer without manager rights loses edit access once the script is approved, rejected or held
  const canWrite =
    canWriteRole && (canEdit || WRITER_EDITABLE_SCRIPT_STATUSES.includes(topic.scriptStatus));
  const team = useClientTeamMembers(topic.clientId, canEdit);
  // A writer without manager rights can only move the script between draft and in review
  const statusOptions = canEdit
    ? SCRIPT_STATUSES
    : SCRIPT_STATUSES.filter(
        (s) => WRITER_SCRIPT_STATUSES.includes(s.value) || s.value === topic.scriptStatus,
      );
  const statusEditable = canWrite;
  const saved = topic.script ?? "";
  const [draft, setDraft] = useState(saved);
  const [saving, setSaving] = useState(false);

  // Pick up a script saved elsewhere (another tab, a refresh) only if the user hasn't
  // changed the box since the last saved version, so typing is never overwritten.
  const prevSaved = useRef(saved);
  useEffect(() => {
    setDraft((current) => (current === prevSaved.current ? saved : current));
    prevSaved.current = saved;
  }, [saved]);

  // The server stores a whitespace-only script as empty, so that isn't an unsaved change
  const dirty = draft !== saved && !(draft.trim() === "" && saved === "");

  useEffect(() => {
    onDirtyChange?.(dirty && canWrite);
    return () => onDirtyChange?.(false);
  }, [dirty, canWrite, onDirtyChange]);
  const hasScript = draft.trim().length > 0;
  const status = getTopicStatus(topic.scriptStatus);
  const words = useMemo(() => countWords(draft), [draft]);

  const save = async () => {
    if (!dirty || saving) return true;
    setSaving(true);
    const ok = await onPatch({ script: draft });
    setSaving(false);
    if (ok) toast.success("Script saved");
    return ok;
  };

  const saveAndContinue = async () => {
    if (!hasScript) return;
    if (dirty && !(await save())) return;
    // The page's guard reads this synchronously; the effect that normally clears it runs after render
    onDirtyChange?.(false);
    onNext();
  };

  const changeStatus = async (value: string) => {
    if (value === topic.scriptStatus) return;
    await onPatch({ scriptStatus: value });
  };

  const changeWriter = async (writerId: string | null) => {
    if (writerId === (topic.scriptWriter?.id ?? null)) return;
    await onPatch({ scriptWriterId: writerId });
  };

  const paste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text) {
        toast.info("Your clipboard is empty");
        return;
      }
      setDraft(text.slice(0, MAX_SCRIPT_LENGTH));
    } catch {
      toast.error("Couldn't read the clipboard. Paste into the box with Ctrl+V instead.");
    }
  };

  return (
    <StepLayout
      title="Script"
      description="Paste the final script for this topic. Mark it Approved once it's signed off."
      headerAside={
        <div className="flex flex-wrap items-end gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="script-writer" className="text-xs text-muted-foreground">
              Script writer
            </Label>
            {canEdit ? (
              <ScriptWriterSelect
                id="script-writer"
                members={team.members}
                hasTeam={team.hasTeam}
                loading={team.loading}
                value={topic.scriptWriter}
                onChange={changeWriter}
                className="w-[200px]"
              />
            ) : (
              <span className="inline-flex py-1.5 text-sm">
                {topic.scriptWriter
                  ? topic.scriptWriter.name || topic.scriptWriter.email
                  : "Unassigned"}
              </span>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="script-status" className="text-xs text-muted-foreground">
              Script status
            </Label>
            {statusEditable ? (
              <Select value={topic.scriptStatus} onValueChange={changeStatus}>
                <SelectTrigger
                  id="script-status"
                  size="sm"
                  className={`w-[180px] border-0 ${status.badge}`}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {statusOptions.map((s) => (
                    <SelectItem key={s.value} value={s.value}>
                      {s.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <span
                className={`inline-flex rounded-md px-3 py-1.5 text-sm font-medium ${status.badge}`}
              >
                {status.label}
              </span>
            )}
          </div>
        </div>
      }
      image={{ src: "/topic-flow/script-step.jpg", alt: "Illustration of a writer drafting a script at a desk" }}
      tips={[
        "Script writers are picked from the team assigned to this client.",
        "Paste the script exactly as it should be read on camera.",
        "Set the status to Approved once the client or team has signed it off. That ticks this step.",
        "Press Ctrl+S to save without leaving the box.",
      ]}
      footer={
        <Button type="button" className="tf-press" onClick={saveAndContinue} disabled={!hasScript || saving}>
          {dirty && canWrite ? "Save & continue" : "Next"}
          <ArrowRight className="h-4 w-4" />
        </Button>
      }
    >
      <div className="space-y-2">
        <textarea
          className="tf-script"
          value={draft}
          onChange={(e) => setDraft(e.target.value.slice(0, MAX_SCRIPT_LENGTH))}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
              e.preventDefault();
              if (canWrite) save();
            }
          }}
          placeholder={canWrite ? "Paste or type the script here…" : "No script has been added yet."}
          disabled={!canWrite}
          aria-label="Script"
          spellCheck
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">
            {words} word{words === 1 ? "" : "s"} · {draft.length.toLocaleString()} characters
          </span>
          <span
            className="tf-save-state"
            data-tone={dirty ? "dirty" : saved ? "saved" : "idle"}
            aria-live="polite"
          >
            {dirty ? "Unsaved changes" : saved ? "All changes saved" : ""}
          </span>
        </div>
      </div>

      {canWrite && (
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="sm" className="tf-press" onClick={paste}>
            <ClipboardPaste className="h-4 w-4" />
            Paste from clipboard
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="tf-press"
            onClick={save}
            disabled={!dirty || saving}
          >
            <Save className="h-4 w-4" />
            {saving ? "Saving…" : "Save"}
          </Button>
        </div>
      )}
    </StepLayout>
  );
}
