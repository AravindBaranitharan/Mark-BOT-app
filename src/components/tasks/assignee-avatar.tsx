"use client";

import { User } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type { BoardUser } from "@/lib/board/types";

export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const first = parts[0][0] ?? "";
  const last = parts.length > 1 ? (parts[parts.length - 1][0] ?? "") : "";
  return (first + last).toUpperCase();
}

interface UserAvatarProps {
  user: Pick<BoardUser, "name" | "avatar">;
  className?: string;
  /** Initials size, for avatars bigger or smaller than the 24px default */
  textClassName?: string;
}

export function UserAvatar({ user, className, textClassName }: UserAvatarProps) {
  return (
    <Avatar className={cn("size-6", className)}>
      {user.avatar ? <AvatarImage src={user.avatar} alt="" /> : null}
      <AvatarFallback
        className={cn(
          "bg-secondary text-[10px] font-medium text-secondary-foreground",
          textClassName,
        )}
      >
        {initialsOf(user.name)}
      </AvatarFallback>
    </Avatar>
  );
}

export function UnassignedAvatar({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "flex size-6 shrink-0 items-center justify-center rounded-full border border-dashed border-muted-foreground/50 text-muted-foreground",
        className,
      )}
    >
      <User className="size-3.5" aria-hidden />
    </span>
  );
}

/** 24px avatar for a card, with the name in a tooltip. */
export function AssigneeAvatar({ user }: { user: BoardUser | null }) {
  const label = user ? user.name : "Unassigned";
  return (
    <Tooltip delayDuration={400}>
      <TooltipTrigger asChild>
        <span className="inline-flex shrink-0" aria-label={label} role="img">
          {user ? (
            <UserAvatar user={user} className="size-7" textClassName="text-xs" />
          ) : (
            <UnassignedAvatar className="size-7" />
          )}
        </span>
      </TooltipTrigger>
      <TooltipContent side="bottom">{label}</TooltipContent>
    </Tooltip>
  );
}
