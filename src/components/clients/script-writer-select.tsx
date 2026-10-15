"use client";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { TopicPerson } from "@/lib/client-topics/constants";
import type { TeamMember } from "./use-client-team-members";

const NONE = "__none__";

const label = (p: Pick<TopicPerson, "name" | "email">) => p.name || p.email;
const isWriter = (m: TeamMember) => /writer/i.test(m.title ?? "");

interface Props {
  members: TeamMember[];
  hasTeam: boolean;
  loading?: boolean;
  /** Currently assigned writer, even if they've since left the team. */
  value: TopicPerson | null;
  onChange: (writerId: string | null) => void;
  disabled?: boolean;
  className?: string;
  id?: string;
}

/** Dropdown to pick a topic's script writer from the client's team. */
export function ScriptWriterSelect({
  members,
  hasTeam,
  loading,
  value,
  onChange,
  disabled,
  className,
  id,
}: Props) {
  // Members with a "writer" job title first, then the rest alphabetically
  const sorted = [...members].sort(
    (a, b) => Number(isWriter(b)) - Number(isWriter(a)) || label(a).localeCompare(label(b)),
  );
  const assignedIsOnTeam = !value || members.some((m) => m.id === value.id);
  const placeholder = loading ? "Loading…" : !hasTeam ? "No team assigned" : "Assign writer";

  return (
    <Select
      value={value?.id ?? NONE}
      onValueChange={(v) => onChange(v === NONE ? null : v)}
      disabled={disabled || (!hasTeam && !value)}
    >
      <SelectTrigger id={id} size="sm" className={className} aria-label="Script writer">
        <SelectValue placeholder={placeholder}>
          {value ? label(value) : <span className="text-muted-foreground">{placeholder}</span>}
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={NONE}>Unassigned</SelectItem>
        {!assignedIsOnTeam && value && (
          <SelectItem value={value.id}>{label(value)} (no longer on team)</SelectItem>
        )}
        {sorted.map((m) => (
          <SelectItem key={m.id} value={m.id}>
            {label(m)}
            {m.title ? ` · ${m.title}` : ""}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
