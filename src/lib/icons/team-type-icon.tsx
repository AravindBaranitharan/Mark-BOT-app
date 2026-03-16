"use client";

import {
  Brain,
  BriefcaseBusiness,
  Clapperboard,
  Cpu,
  FlaskConical,
  Handshake,
  Megaphone,
  PenTool,
  PiggyBank,
  Settings,
  Share2,
  ShieldCheck,
  Users,
  UsersRound,
  Video,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { TEAM_TYPE_CONFIG, DEFAULT_TEAM_TYPE_ID } from "@/lib/constants/team-types";

const ICON_COMPONENTS: Record<string, LucideIcon> = {
  users: Users,
  "users-round": UsersRound,
  clapperboard: Clapperboard,
  megaphone: Megaphone,
  handshake: Handshake,
  video: Video,
  cpu: Cpu,
  "share-2": Share2,
  settings: Settings,
  "flask-conical": FlaskConical,
  brain: Brain,
  "briefcase-business": BriefcaseBusiness,
  "pen-tool": PenTool,
  "shield-check": ShieldCheck,
  "piggy-bank": PiggyBank,
};

export const getTeamTypeIconComponent = (
  iconKey?: string
): LucideIcon => {
  if (iconKey && ICON_COMPONENTS[iconKey]) {
    return ICON_COMPONENTS[iconKey];
  }

  const fallbackKey = TEAM_TYPE_CONFIG[DEFAULT_TEAM_TYPE_ID].icon;
  return ICON_COMPONENTS[fallbackKey] || Users;
};
