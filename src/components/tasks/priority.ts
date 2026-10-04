import {
  ArrowDown,
  ArrowUp,
  ChevronsUp,
  Equal,
  type LucideIcon,
} from "lucide-react";
import type { BoardPriority } from "@/lib/board/types";

export interface PriorityMeta {
  label: string;
  Icon: LucideIcon;
  /** Icon / text colour */
  text: string;
  /** 3px edge on the card */
  edge: string;
}

/**
 * Every level has its own hue AND its own icon, so priority is never
 * conveyed by colour alone.
 */
export const PRIORITY_META: Record<BoardPriority, PriorityMeta> = {
  URGENT: {
    label: "Urgent",
    Icon: ChevronsUp,
    text: "text-red-600 dark:text-red-400",
    edge: "bg-red-500",
  },
  HIGH: {
    label: "High",
    Icon: ArrowUp,
    text: "text-orange-600 dark:text-orange-400",
    edge: "bg-orange-500",
  },
  MEDIUM: {
    label: "Medium",
    Icon: Equal,
    text: "text-amber-600 dark:text-amber-400",
    edge: "bg-amber-400",
  },
  LOW: {
    label: "Low",
    Icon: ArrowDown,
    text: "text-slate-500 dark:text-slate-400",
    edge: "bg-slate-300 dark:bg-slate-600",
  },
};

/** Display order in pickers: most urgent first */
export const PRIORITY_ORDER: BoardPriority[] = [
  "URGENT",
  "HIGH",
  "MEDIUM",
  "LOW",
];
