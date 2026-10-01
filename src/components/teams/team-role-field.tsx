"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  MAX_TEAM_ROLE_LENGTH,
  TEAM_ROLE_PRESETS,
} from "@/lib/constants/team-roles";

const NONE = "__none__";
const OTHER = "__other__";

interface TeamRoleFieldProps {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}

/**
 * Pick a job role within the team from the presets, or choose "Other…" and
 * type a custom one. An empty value means no team role is set.
 */
export function TeamRoleField({
  value,
  onChange,
  disabled,
}: TeamRoleFieldProps) {
  const isPreset = (TEAM_ROLE_PRESETS as readonly string[]).includes(value);
  // Stays true while the user is typing a custom value, even when the text
  // temporarily matches nothing or is empty.
  const [customMode, setCustomMode] = useState(Boolean(value) && !isPreset);

  const selectValue = customMode ? OTHER : value || NONE;

  const handleSelect = (next: string) => {
    if (next === OTHER) {
      setCustomMode(true);
      if (isPreset) onChange("");
      return;
    }
    setCustomMode(false);
    onChange(next === NONE ? "" : next);
  };

  return (
    <div className="space-y-2">
      <Select
        value={selectValue}
        onValueChange={handleSelect}
        disabled={disabled}
      >
        <SelectTrigger>
          <SelectValue placeholder="Select team role" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>No team role</SelectItem>
          {TEAM_ROLE_PRESETS.map((preset) => (
            <SelectItem key={preset} value={preset}>
              {preset}
            </SelectItem>
          ))}
          <SelectItem value={OTHER}>Other…</SelectItem>
        </SelectContent>
      </Select>
      {customMode && (
        <Input
          autoFocus
          placeholder="Enter custom team role"
          maxLength={MAX_TEAM_ROLE_LENGTH}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
        />
      )}
    </div>
  );
}
