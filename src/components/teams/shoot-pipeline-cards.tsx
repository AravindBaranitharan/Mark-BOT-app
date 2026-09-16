"use client";

import { useMemo, useState, useCallback } from "react";
import { logger } from "@/lib/logger";
import { useAblyChannels } from "@/contexts/ably-provider";
import { useRouter } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Camera,
  Archive,
  Loader2,
  Lightbulb,
  MessageCircleQuestion,
  PenLine,
  FileText,
  Clapperboard,
  Scissors,
  Send,
  Pin,
  Circle,
  CheckCircle,
  Ban,
  Video,
  Clock,
} from "lucide-react";
import { format } from "date-fns";
import { toast } from "sonner";
import { toLocalISOString } from "@/lib/utils";

type StageStatus = "not_started" | "in_progress" | "completed" | "blocked";

interface ShootStage {
  id: string;
  stage: string;
  status: StageStatus;
  dueDate?: string;
  completedAt?: string;
  notes?: string;
  blockers: string[];
  assignedTo?: {
    id: string;
    name: string;
    email: string;
  };
}

interface Shoot {
  id: string;
  title: string;
  date: string;
  status?: "scheduled" | "completed" | "cancelled" | "postponed" | "missed";
  client: {
    id: string;
    name: string;
    requiresTopicsApproval?: boolean;
  };
  team: {
    name: string;
    color: string;
  };
  stages?: ShootStage[];
  shootStages?: ShootStage[];
}

interface ShootPipelineCardsProps {
  shoots: Shoot[];
  teamMembers: Array<{
    id: string;
    name: string;
    email: string;
  }>;
  deadlines?: PipelineDeadline[]; // Optional deadlines array
  teamId?: string; // Optional teamId for navigation
  clientId?: string; // Optional clientId for client-specific archive navigation
  onStagesUpdated?: () => Promise<void> | void;
  canPerformActions?: boolean; // Whether user can perform actions (edit, update stages, etc.)
  showArchived?: boolean; // If true, show archived shoots instead of active ones
}

interface PipelineDeadline {
  id: string;
  title?: string | null;
  type?: string | null;
  dueDate?: string | Date | null;
  shootId?: string | null;
  status?: string | null;
  metadata?: {
    shootId?: string | null;
  } | null;
  shoot?: {
    id?: string | null;
  } | null;
}

type DeadlineDueDateMap = Record<
  string,
  Record<
    string,
    {
      dueDate: string;
      deadlineIds: string[];
    }
  >
>;

type StageDeadlineLookupMap = Record<
  string,
  Record<string, PipelineDeadline[]>
>;

const STAGE_CONFIG = {
  topics_planning: {
    label: "Topics Planning",
    icon: Lightbulb,
  },
  client_approval_topics: {
    label: "Topics Approval",
    icon: MessageCircleQuestion,
  },
  script_writing: {
    label: "Script Writing",
    icon: PenLine,
  },
  client_approval_script: {
    label: "Script Approval",
    icon: FileText,
  },
  shooting: {
    label: "Shoot",
    icon: Clapperboard,
  },
  editing: {
    label: "Editing",
    icon: Scissors,
  },
  delivery: {
    label: "Delivery",
    icon: Send,
  },
};

const STAGE_ORDER = [
  "topics_planning",
  "client_approval_topics",
  "script_writing",
  "client_approval_script",
  "shooting",
  "editing",
  "delivery",
];

const STAGE_STATUS_VALUES: readonly StageStatus[] = [
  "not_started",
  "in_progress",
  "completed",
  "blocked",
] as const;

const STATUS_LABELS: Record<StageStatus, string> = {
  not_started: "Not Started",
  in_progress: "In Progress",
  completed: "Completed",
  blocked: "Blocked",
};

const STATUS_ICONS: Record<StageStatus, { icon: typeof Circle; className?: string }> = {
  not_started: { icon: Circle },
  in_progress: { icon: Circle, className: "fill-yellow-400 text-yellow-400" },
  completed: { icon: CheckCircle },
  blocked: { icon: Ban },
};

const STATUS_PRIORITY: Record<StageStatus, number> = {
  blocked: 0,
  not_started: 1,
  in_progress: 2,
  completed: 3,
};

const mapStageStatusToDeadlineStatus = (status: StageStatus): string => {
  switch (status) {
    case "completed":
      return "completed";
    case "in_progress":
      return "in_progress";
    case "blocked":
      return "in_progress";
    default:
      return "pending";
  }
};

const normalizeDeadlineType = (deadline: PipelineDeadline | undefined) => {
  if (!deadline) return "";

  // Normalize the type field (remove special chars, lowercase, etc.)
  const normalizedType = (deadline.type ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "");

  // Check if the normalized type already matches a stage key exactly
  const stageKeys = [
    "topics_planning",
    "client_approval_topics",
    "script_writing",
    "client_approval_script",
    "shooting",
    "editing",
    "delivery",
  ];

  if (stageKeys.includes(normalizedType)) {
    return normalizedType;
  }

  // Combine type and title for keyword matching
  const combined = `${deadline.type ?? ""} ${deadline.title ?? ""}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "");

  // Check for compound patterns first (more specific)
  if (
    combined.includes("client") &&
    combined.includes("topic") &&
    combined.includes("approval")
  ) {
    return "client_approval_topics";
  }

  if (
    combined.includes("client") &&
    combined.includes("script") &&
    combined.includes("approval")
  ) {
    return "client_approval_script";
  }

  // Then check for individual keywords
  if (combined.includes("topic")) {
    return "topics_planning";
  }

  if (combined.includes("script")) {
    return "script_writing";
  }

  if (combined.includes("shoot")) {
    return "shooting";
  }

  if (combined.includes("edit")) {
    return "editing";
  }

  if (combined.includes("deliver")) {
    return "delivery";
  }

  return combined;
};

const getDeadlineShootId = (deadline: PipelineDeadline) => {
  return (
    deadline.shootId ?? deadline.shoot?.id ?? deadline.metadata?.shootId ?? ""
  );
};

const getDeadlineTime = (deadline: PipelineDeadline) => {
  const value = deadline.dueDate;
  if (!value) return Number.POSITIVE_INFINITY;
  const date = typeof value === "string" ? new Date(value) : value;
  return date.getTime();
};

const toIsoString = (value?: string | Date | null) => {
  if (!value) return undefined;
  if (typeof value === "string") return value;
  // Use local timezone (IST) instead of UTC
  return toLocalISOString(value);
};

interface ResolveStageDueDateOptions {
  shootId: string;
  stageKey: string;
  deadlines: PipelineDeadline[];
  dueDateMap?: DeadlineDueDateMap;
}

const resolveStageDueDate = ({
  shootId,
  stageKey,
  deadlines,
  dueDateMap,
  shootDate,
}: ResolveStageDueDateOptions & { shootDate?: string | Date }):
  | string
  | undefined => {
  const normalizedStageKey = normalizeStageKey(stageKey);
  const shootKey = String(shootId);

  const mappedEntry = normalizedStageKey
    ? dueDateMap?.[shootKey]?.[normalizedStageKey]
    : undefined;

  const deadlineDueDate =
    mappedEntry?.dueDate ??
    getStageDueDate(shootId, stageKey, deadlines, dueDateMap);

  if (deadlineDueDate) {
    return toIsoString(deadlineDueDate);
  }

  // For the "shooting" stage, use the shoot date directly if no deadline exists
  // This prevents the need to create a separate deadline entity
  if (normalizedStageKey === "shooting" && shootDate) {
    return toIsoString(shootDate);
  }

  return undefined;
};

interface StageStatusUpdateOptions {
  shootId: string;
  stageId: string;
  stageKey: string;
  targetStatus: StageStatus;
  initialStatus: StageStatus;
  dueDate?: string;
}

const ensureStageStatusUpdate = async ({
  shootId,
  stageId,
  stageKey,
  targetStatus,
  initialStatus,
  dueDate,
}: StageStatusUpdateOptions) => {
  const patchStage = async (targetId: string) => {
    const response = await fetch(`/api/shoots/${shootId}/stages/${targetId}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ status: targetStatus }),
    });

    let json: any = null;
    try {
      json = await response.json();
    } catch (error) {
      json = null;
    }

    return { response, json, stageId: targetId };
  };

  let { response, json, stageId: targetStageId } = await patchStage(stageId);

  const isNotFoundError =
    response.status === 404 &&
    json?.error &&
    json.error.toLowerCase().includes("stage not found");

  if (isNotFoundError) {
    const createResponse = await fetch(`/api/shoots/${shootId}/stages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        stage: stageKey,
        initialStatus,
        dueDate,
      }),
    });

    const createJson = await createResponse.json().catch(() => null);

    if (
      !createResponse.ok ||
      !createJson?.success ||
      !createJson?.data?.stage?.id
    ) {
      const message =
        createJson?.error || "Failed to create stage before updating status";
      throw new Error(message);
    }

    targetStageId = createJson.data.stage.id as string;

    ({ response, json } = await patchStage(targetStageId));
  }

  if (!response.ok || !json?.success) {
    // Check for authorization errors
    if (
      response.status === 403 ||
      json?.error?.includes("authorized") ||
      json?.error?.includes("permission")
    ) {
      throw new Error("403: You are not authorized to perform this action");
    }
    const message =
      json?.error ||
      (response.status === 404
        ? "Stage not found for this shoot"
        : "Failed to update stage status");
    throw new Error(message);
  }

  return { result: json, stageId: targetStageId };
};

const normalizeStageKey = (stageKey: string | undefined | null) => {
  if (!stageKey) return "";
  const normalized = stageKey
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "");

  if (
    normalized.includes("client") &&
    normalized.includes("topic") &&
    normalized.includes("approval")
  ) {
    return "client_approval_topics";
  }

  if (
    normalized.includes("client") &&
    normalized.includes("script") &&
    normalized.includes("approval")
  ) {
    return "client_approval_script";
  }

  if (normalized.includes("topic")) {
    return "topics_planning";
  }

  if (normalized.includes("script")) {
    return "script_writing";
  }

  if (normalized.includes("shoot")) {
    return "shooting";
  }

  if (normalized.includes("edit")) {
    return "editing";
  }

  if (normalized.includes("deliver")) {
    return "delivery";
  }

  return normalized;
};

const getStageDueDate = (
  shootId: string,
  stageKey: string,
  deadlines: PipelineDeadline[],
  dueDateMap?: DeadlineDueDateMap,
): string | undefined => {
  const normalizedStageKey = normalizeStageKey(stageKey);
  const shootIdValue = String(shootId);

  const mappedEntry = dueDateMap?.[shootIdValue]?.[normalizedStageKey];
  if (mappedEntry?.dueDate) {
    return mappedEntry.dueDate;
  }

  const matching = deadlines
    .filter((deadline) => {
      const deadlineShootId = getDeadlineShootId(deadline);
      return (
        deadlineShootId !== undefined &&
        deadlineShootId !== null &&
        String(deadlineShootId) === shootIdValue &&
        normalizeDeadlineType(deadline) === normalizedStageKey
      );
    })
    .sort((a, b) => getDeadlineTime(a) - getDeadlineTime(b));

  const earliest = matching[0];
  return earliest ? toIsoString(earliest.dueDate) : undefined;
};

const toTitleCase = (value: string) =>
  value
    .split(/[_\s]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");

const resolveStageKey = (stage: ShootStage) => {
  const normalized = normalizeStageKey(stage.stage);
  return normalized || stage.stage;
};

const getStageOrderIndex = (stage: ShootStage) => {
  const key = resolveStageKey(stage);
  const index = STAGE_ORDER.indexOf(key);
  return index === -1 ? STAGE_ORDER.length + 1 : index;
};

const getOrderedStages = (stages: ShootStage[]) =>
  [...stages].sort((a, b) => {
    const orderDiff = getStageOrderIndex(a) - getStageOrderIndex(b);
    if (orderDiff !== 0) return orderDiff;
    return resolveStageKey(a).localeCompare(resolveStageKey(b));
  });

const normalizeStageProgression = (stages: ShootStage[]): ShootStage[] => {
  if (!stages || stages.length === 0) {
    return [];
  }

  const orderedStages = getOrderedStages(stages).map((stage) => ({ ...stage }));
  let activeStageAssigned = false;

  for (const stage of orderedStages) {
    if (stage.status === "completed") {
      continue;
    }

    if (stage.status === "blocked") {
      activeStageAssigned = true;
      continue;
    }

    if (!activeStageAssigned) {
      stage.status = "in_progress";
      activeStageAssigned = true;
      continue;
    }

    if (stage.status === "in_progress") {
      stage.status = "not_started";
    }
  }

  return orderedStages;
};

const resolveStageConfig = (stageKey: string) => {
  const config = STAGE_CONFIG[stageKey as keyof typeof STAGE_CONFIG];
  if (config) {
    return config;
  }
  return {
    label: toTitleCase(stageKey || "Stage"),
    icon: Pin,
  };
};

const getCurrentStage = (stages: ShootStage[]): ShootStage | undefined => {
  if (!stages || stages.length === 0) return undefined;
  const ordered = getOrderedStages(stages);
  const firstNotCompleted = ordered.find(
    (stage) => stage.status !== "completed",
  );
  return firstNotCompleted ?? ordered[ordered.length - 1];
};

const hasIncompletePreviousStages = (
  stages: ShootStage[],
  targetStageId: string,
) => {
  if (!stages || stages.length === 0) return false;
  const ordered = getOrderedStages(stages);
  const index = ordered.findIndex((stage) => stage.id === targetStageId);
  if (index <= 0) return false;
  return ordered.slice(0, index).some((stage) => stage.status !== "completed");
};

const coerceStageStatus = (value?: string | null): StageStatus => {
  if (!value) return "not_started";
  return STAGE_STATUS_VALUES.includes(value as StageStatus)
    ? (value as StageStatus)
    : "not_started";
};

interface PendingStatusChange {
  shootId: string;
  stageId: string;
  stageKey: string;
  stageLabel: string;
  shootTitle: string;
  nextStatus: StageStatus;
  currentStatus: StageStatus;
  stageDueDate?: string;
}

export function ShootPipelineCards({
  shoots,
  teamMembers,
  deadlines = [],
  teamId,
  clientId,
  onStagesUpdated,
  canPerformActions = true,
  showArchived = false,
}: ShootPipelineCardsProps) {
  const router = useRouter();
  const [showCompletedSheet, setShowCompletedSheet] = useState(false);
  const [pendingStatusChange, setPendingStatusChange] =
    useState<PendingStatusChange | null>(null);
  const [updatingStage, setUpdatingStage] = useState(false);

  // Real-time: when stages are updated for any of these shoots (e.g. by another user), refetch
  const stageChannels = useMemo(
    () => shoots.map((s) => `shoots:${s.id}`),
    [shoots.map((s) => s.id).join(",")],
  );
  const handleStagesRealtime = useCallback(() => {
    onStagesUpdated?.();
  }, [onStagesUpdated]);
  useAblyChannels(stageChannels, handleStagesRealtime);

  const performStageStatusUpdate = async (change: PendingStatusChange) => {
    try {
      setUpdatingStage(true);
      const { result, stageId: updatedStageId } = await ensureStageStatusUpdate(
        {
          shootId: change.shootId,
          stageId: change.stageId,
          stageKey: change.stageKey,
          targetStatus: change.nextStatus,
          initialStatus: change.currentStatus,
          dueDate: change.stageDueDate,
        },
      );

      change.stageId = updatedStageId;

      await syncDeadlineStatuses(
        change.shootId,
        change.stageKey,
        change.nextStatus,
      );

      if (
        change.nextStatus === "completed" &&
        result?.data?.stages &&
        Array.isArray(result.data.stages)
      ) {
        try {
          const normalizedStages: ShootStage[] = result.data.stages.map(
            (stage: any, index: number): ShootStage => ({
              id: stage.id ?? `${change.shootId}-stage-${index}`,
              stage: normalizeStageKey(stage.stage) || stage.stage,
              status: coerceStageStatus(stage.status),
              dueDate: toIsoString(stage.dueDate),
              completedAt: toIsoString(stage.completedAt),
              notes: stage.notes ?? undefined,
              blockers: Array.isArray(stage.blockers) ? stage.blockers : [],
              assignedTo: stage.assignedTo
                ? {
                    id: stage.assignedTo.id,
                    name: stage.assignedTo.name ?? "",
                    email: stage.assignedTo.email ?? "",
                  }
                : undefined,
            }),
          );

          const orderedStages = getOrderedStages(normalizedStages);
          const currentIndex = orderedStages.findIndex(
            (stage) => stage.id === change.stageId,
          );

          if (currentIndex !== -1) {
            const nextStage = orderedStages
              .slice(currentIndex + 1)
              .find((stage) => stage.status !== "completed");

            if (nextStage && nextStage.status !== "in_progress") {
              try {
                const { stageId: nextStageId } = await ensureStageStatusUpdate({
                  shootId: change.shootId,
                  stageId: nextStage.id,
                  stageKey: nextStage.stage,
                  targetStatus: "in_progress",
                  initialStatus: coerceStageStatus(nextStage.status),
                  dueDate: toIsoString(nextStage.dueDate),
                });
                await syncDeadlineStatuses(
                  change.shootId,
                  nextStage.stage,
                  "in_progress",
                );
              } catch (activationError) {
                console.warn(
                  "Failed to auto-activate next stage:",
                  activationError,
                );
              }
            }
          }
        } catch (activationError) {
          console.warn("Auto activation error:", activationError);
        }
      } else if (
        change.nextStatus === "in_progress" &&
        result?.data?.stages &&
        Array.isArray(result.data.stages)
      ) {
        try {
          const normalizedStages: ShootStage[] = result.data.stages.map(
            (stage: any, index: number): ShootStage => ({
              id: stage.id ?? `${change.shootId}-stage-${index}`,
              stage: normalizeStageKey(stage.stage) || stage.stage,
              status: coerceStageStatus(stage.status),
              dueDate: toIsoString(stage.dueDate),
              completedAt: toIsoString(stage.completedAt),
              notes: stage.notes ?? undefined,
              blockers: Array.isArray(stage.blockers) ? stage.blockers : [],
              assignedTo: stage.assignedTo
                ? {
                    id: stage.assignedTo.id,
                    name: stage.assignedTo.name ?? "",
                    email: stage.assignedTo.email ?? "",
                  }
                : undefined,
            }),
          );

          const orderedStages = getOrderedStages(normalizedStages);
          const reopenedIndex = orderedStages.findIndex(
            (stage) => stage.id === change.stageId,
          );

          if (reopenedIndex !== -1) {
            const subsequentStages = orderedStages.slice(reopenedIndex + 1);
            for (const stage of subsequentStages) {
              if (stage.status === "not_started") {
                continue;
              }

              try {
                await ensureStageStatusUpdate({
                  shootId: change.shootId,
                  stageId: stage.id,
                  stageKey: stage.stage,
                  targetStatus: "not_started",
                  initialStatus: coerceStageStatus(stage.status),
                  dueDate: toIsoString(stage.dueDate),
                });
                await syncDeadlineStatuses(
                  change.shootId,
                  stage.stage,
                  "not_started",
                );
              } catch (deactivationError) {
                console.warn(
                  "Failed to reset downstream stage to Not Started:",
                  deactivationError,
                );
              }
            }
          }
        } catch (reopenError) {
          console.warn("Stage reopen normalization error:", reopenError);
        }
      }

      toast.success(
        `${change.stageLabel} marked ${STATUS_LABELS[
          change.nextStatus
        ].toLowerCase()} for "${change.shootTitle}"`,
      );

      if (onStagesUpdated) {
        await onStagesUpdated();
      } else {
        router.refresh();
      }
    } catch (error) {
      logger.error("Stage status update error:", error);
      // Check if it's an authorization error
      if (
        error instanceof Error &&
        (error.message.includes("403") ||
          error.message.includes("authorized") ||
          error.message.includes("permission"))
      ) {
        toast.error("You are not authorized to perform this action");
      } else {
        toast.error(
          error instanceof Error
            ? error.message
            : "Failed to update stage status",
        );
      }
    } finally {
      setUpdatingStage(false);
      setPendingStatusChange(null);
    }
  };

  const requestStageCompletion = (
    shoot: Shoot,
    stage: ShootStage,
    stages: ShootStage[],
  ) => {
    // Authorization check - prevent unauthorized actions
    if (!canPerformActions) {
      toast.error("You are not authorized to perform this action");
      return;
    }

    if (updatingStage || stage.status === "completed") {
      return;
    }

    if (hasIncompletePreviousStages(stages, stage.id)) {
      toast.error("Complete previous stages before moving ahead.");
      return;
    }

    if (stage.status !== "in_progress") {
      toast.error(
        "This stage will move to In Progress once the previous stage is completed.",
      );
      return;
    }

    const stageConfig = resolveStageConfig(stage.stage);
    const change: PendingStatusChange = {
      shootId: shoot.id,
      stageId: stage.id,
      stageKey: stage.stage,
      stageLabel: stageConfig.label,
      shootTitle: shoot.title,
      nextStatus: "completed",
      currentStatus: stage.status,
      stageDueDate: stage.dueDate ? toIsoString(stage.dueDate) : undefined,
    };

    setPendingStatusChange(change);
  };

  const requestStageReopen = (
    shoot: Shoot,
    stage: ShootStage,
    stages: ShootStage[],
  ) => {
    // Authorization check - prevent unauthorized actions
    if (!canPerformActions) {
      toast.error("You are not authorized to perform this action");
      return;
    }

    if (updatingStage || stage.status !== "completed") {
      return;
    }

    const stageConfig = resolveStageConfig(stage.stage);

    if (hasIncompletePreviousStages(stages, stage.id)) {
      toast.error("Reopen earlier stages in order.");
      return;
    }

    const change: PendingStatusChange = {
      shootId: shoot.id,
      stageId: stage.id,
      stageKey: stage.stage,
      stageLabel: stageConfig.label,
      shootTitle: shoot.title,
      nextStatus: "in_progress",
      currentStatus: stage.status,
      stageDueDate: stage.dueDate ? toIsoString(stage.dueDate) : undefined,
    };

    setPendingStatusChange(change);
  };

  const requestStageBacktrack = (
    shoot: Shoot,
    currentStage: ShootStage,
    orderedStages: ShootStage[],
  ) => {
    // Authorization check - prevent unauthorized actions
    if (!canPerformActions) {
      toast.error("You are not authorized to perform this action");
      return;
    }

    if (updatingStage) {
      return;
    }

    const currentIndex = orderedStages.findIndex(
      (stage) => stage.id === currentStage.id,
    );

    if (currentIndex <= 0) {
      toast.error("No previous stage available to backtrack.");
      return;
    }

    const previousStage = orderedStages[currentIndex - 1];

    if (previousStage.status === "in_progress") {
      toast.error("Previous stage is already in progress.");
      return;
    }

    const stageConfig = resolveStageConfig(previousStage.stage);

    setPendingStatusChange({
      shootId: shoot.id,
      stageId: previousStage.id,
      stageKey: previousStage.stage,
      stageLabel: stageConfig.label,
      shootTitle: shoot.title,
      nextStatus: "in_progress",
      currentStatus: previousStage.status,
      stageDueDate: previousStage.dueDate
        ? toIsoString(previousStage.dueDate)
        : undefined,
    });
  };

  const renderStageStatusSection = (shoot: Shoot, stages: ShootStage[]) => {
    const orderedStages = getOrderedStages(stages);
    const currentStage = getCurrentStage(orderedStages);

    if (!currentStage) {
      return (
        <div className="text-xs text-gray-500 italic">
          No stages configured for this shoot.
        </div>
      );
    }

    const stageConfig = resolveStageConfig(currentStage.stage);
    const previousIncomplete = hasIncompletePreviousStages(
      orderedStages,
      currentStage.id,
    );
    const currentIndex = orderedStages.findIndex(
      (stage) => stage.id === currentStage.id,
    );
    const previousStage =
      currentIndex > 0 ? orderedStages[currentIndex - 1] : undefined;
    const canBacktrack =
      previousStage && previousStage.status !== "in_progress";

    return (
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs font-medium text-gray-700">
          <span className="flex items-center gap-2">
            <span>Current Stage:</span>
            <span className="flex items-center gap-1 text-gray-900 font-semibold">
              <stageConfig.icon className="h-3.5 w-3.5" />
              <span>{stageConfig.label}</span>
            </span>
          </span>
          <Badge
            variant="outline"
            className="text-[10px] uppercase tracking-wide px-2 py-0.5"
          >
            {STATUS_LABELS[currentStage.status]}
          </Badge>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canBacktrack && previousStage && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 px-3 text-xs"
              disabled={updatingStage || !canPerformActions}
              onClick={() =>
                canPerformActions &&
                requestStageBacktrack(shoot, currentStage, orderedStages)
              }
            >
              Go Back
            </Button>
          )}
          <Button
            type="button"
            variant="default"
            size="sm"
            className="h-8 px-3 text-xs"
            disabled={
              updatingStage ||
              currentStage.status === "completed" ||
              previousIncomplete ||
              !canPerformActions
            }
            title={
              !canPerformActions
                ? "You don't have permission to perform this action."
                : previousIncomplete
                  ? "Complete previous stages first."
                  : currentStage.status === "completed"
                    ? "Stage already completed."
                    : undefined
            }
            onClick={() =>
              canPerformActions &&
              requestStageCompletion(shoot, currentStage, orderedStages)
            }
          >
            Completed
          </Button>
        </div>

        {previousIncomplete && currentStage.status !== "completed" && (
          <p className="text-[11px] text-amber-600">
            Complete earlier stages before progressing to the next phase.
          </p>
        )}
      </div>
    );
  };

  const deadlineDueDateMap = useMemo<DeadlineDueDateMap>(() => {
    const map: DeadlineDueDateMap = {};

    deadlines.forEach((deadline) => {
      const shootId = getDeadlineShootId(deadline);
      if (!shootId) return;

      const stageKey = normalizeDeadlineType(deadline);
      if (!stageKey) return;

      const dueDate = toIsoString(deadline.dueDate);
      if (!dueDate) return;

      const shootKey = String(shootId);
      const candidateTime = getDeadlineTime(deadline);

      if (!map[shootKey]) {
        map[shootKey] = {};
      }

      const existingEntry = map[shootKey][stageKey];
      if (!existingEntry) {
        map[shootKey][stageKey] = {
          dueDate,
          deadlineIds: deadline.id ? [deadline.id] : [],
        };
        return;
      }

      const existingTime = new Date(existingEntry.dueDate).getTime();

      if (candidateTime < existingTime) {
        map[shootKey][stageKey] = {
          dueDate,
          deadlineIds: deadline.id ? [deadline.id] : [],
        };
      } else if (candidateTime === existingTime) {
        if (deadline.id) {
          map[shootKey][stageKey] = {
            dueDate: existingEntry.dueDate,
            deadlineIds: existingEntry.deadlineIds.includes(deadline.id)
              ? existingEntry.deadlineIds
              : [...existingEntry.deadlineIds, deadline.id],
          };
        }
      }
    });

    return map;
  }, [deadlines]);

  const stageDeadlineLookup = useMemo<StageDeadlineLookupMap>(() => {
    const map: StageDeadlineLookupMap = {};

    deadlines.forEach((deadline) => {
      const shootId = getDeadlineShootId(deadline);
      if (!shootId) return;

      const stageKey = normalizeDeadlineType(deadline);
      if (!stageKey) return;

      const shootKey = String(shootId);
      if (!map[shootKey]) {
        map[shootKey] = {};
      }
      if (!map[shootKey][stageKey]) {
        map[shootKey][stageKey] = [];
      }

      map[shootKey][stageKey].push(deadline);
    });

    return map;
  }, [deadlines]);

  const syncDeadlineStatuses = async (
    shootId: string,
    stageKey: string,
    stageStatus: StageStatus,
  ) => {
    const normalizedStageKey = normalizeStageKey(stageKey);
    if (!normalizedStageKey) {
      return;
    }

    const shootKey = String(shootId);
    const deadlinesForStage =
      stageDeadlineLookup[shootKey]?.[normalizedStageKey];
    if (!deadlinesForStage || deadlinesForStage.length === 0) {
      return;
    }

    const targetStatus = mapStageStatusToDeadlineStatus(stageStatus);

    await Promise.all(
      deadlinesForStage.map(async (deadline) => {
        if (!deadline.id) {
          return;
        }

        const currentStatus = deadline.status ?? "pending";
        if (currentStatus === targetStatus) {
          return;
        }

        try {
          const response = await fetch(`/api/deadlines/${deadline.id}`, {
            method: "PATCH",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ status: targetStatus }),
          });

          if (!response.ok) {
            console.warn(
              `Failed to sync deadline ${deadline.id} status (${response.status})`,
            );
          }
        } catch (error) {
          console.warn(`Failed to sync deadline ${deadline.id} status:`, error);
        }
      }),
    );
  };

  // Create pipeline stages for each shoot (without automatic dates)
  const createPipelineStages = (shoot: Shoot): ShootStage[] => {
    const stages: ShootStage[] = [];

    // Create stages based on client requirements
    const stagesToCreate = [...STAGE_ORDER];

    // Remove topics approval if client doesn't require it
    if (!shoot.client.requiresTopicsApproval) {
      const topicsApprovalIndex = stagesToCreate.indexOf(
        "client_approval_topics",
      );
      if (topicsApprovalIndex > -1) {
        stagesToCreate.splice(topicsApprovalIndex, 1);
      }
    }

    stagesToCreate.forEach((stageKey, index) => {
      const dueDate = resolveStageDueDate({
        shootId: shoot.id,
        stageKey,
        deadlines,
        dueDateMap: deadlineDueDateMap,
        shootDate: shoot.date, // Pass shoot date so shooting stage can use it directly
      });

      stages.push({
        id: `${shoot.id}-${stageKey}`,
        stage: stageKey,
        status: "not_started",
        dueDate,
        notes: "",
        blockers: [],
        assignedTo:
          teamMembers.length > 0
            ? teamMembers[index % teamMembers.length]
            : undefined,
      });
    });

    return stages;
  };

  // Group stages by shoot
  const stagesByShoot = shoots.reduce(
    (acc, shoot) => {
      const shootWithDefaults: Shoot = {
        ...shoot,
        client: {
          ...shoot.client,
          requiresTopicsApproval: shoot.client?.requiresTopicsApproval ?? false,
        },
        team: {
          ...shoot.team,
          name: shoot.team?.name ?? "",
          color: shoot.team?.color ?? "",
        },
      };

      const rawStageSource =
        (shoot.stages && shoot.stages.length > 0 && shoot.stages) ||
        (shoot.shootStages &&
          shoot.shootStages.length > 0 &&
          shoot.shootStages) ||
        [];

      const defaultStages = createPipelineStages(shoot);

      const existingStageMap = new Map<string, ShootStage>();

      rawStageSource.forEach((stage, index) => {
        const normalizedStageKey = normalizeStageKey(stage.stage);
        const resolvedStageKey = normalizedStageKey || stage.stage;

        if (!resolvedStageKey) {
          return;
        }

        const normalizedStage: ShootStage = {
          ...stage,
          id: stage.id ?? `${shoot.id}-${resolvedStageKey}-${index}`,
          stage: resolvedStageKey,
          status: coerceStageStatus(stage.status),
          dueDate: toIsoString(stage.dueDate),
          completedAt: toIsoString(stage.completedAt),
          blockers: Array.isArray(stage.blockers) ? stage.blockers : [],
        };

        const existing = existingStageMap.get(resolvedStageKey);

        if (
          !existing ||
          STATUS_PRIORITY[normalizedStage.status] >=
            STATUS_PRIORITY[existing.status]
        ) {
          existingStageMap.set(resolvedStageKey, normalizedStage);
        }
      });

      const mergedStages = defaultStages
        .map((defaultStage, index) => {
          const resolvedStageKey =
            normalizeStageKey(defaultStage.stage) || defaultStage.stage;
          if (!resolvedStageKey) {
            return {
              ...defaultStage,
              id: defaultStage.id ?? `${shoot.id}-stage-${index}`,
              status: coerceStageStatus(defaultStage.status),
              blockers: defaultStage.blockers ?? [],
              dueDate: resolveStageDueDate({
                shootId: shoot.id,
                stageKey: defaultStage.stage,
                deadlines,
                dueDateMap: deadlineDueDateMap,
                shootDate: shoot.date,
              }),
            };
          }

          const existingStage = existingStageMap.get(resolvedStageKey);

          if (!existingStage) {
            return {
              ...defaultStage,
              id: defaultStage.id ?? `${shoot.id}-${resolvedStageKey}`,
              stage: resolvedStageKey,
              status: coerceStageStatus(defaultStage.status),
              blockers: defaultStage.blockers ?? [],
              dueDate: resolveStageDueDate({
                shootId: shoot.id,
                stageKey: resolvedStageKey,
                deadlines,
                dueDateMap: deadlineDueDateMap,
                shootDate: shoot.date,
              }),
            };
          }

          existingStageMap.delete(resolvedStageKey);

          return {
            ...defaultStage,
            ...existingStage,
            id:
              existingStage.id ??
              defaultStage.id ??
              `${shoot.id}-${resolvedStageKey}-${index}`,
            stage: resolvedStageKey,
            status: coerceStageStatus(existingStage.status),
            blockers: Array.isArray(existingStage.blockers)
              ? existingStage.blockers
              : (defaultStage.blockers ?? []),
            dueDate: resolveStageDueDate({
              shootId: shoot.id,
              stageKey: resolvedStageKey,
              deadlines,
              dueDateMap: deadlineDueDateMap,
              shootDate: shoot.date,
            }),
            completedAt:
              toIsoString(existingStage.completedAt) ??
              toIsoString(defaultStage.completedAt),
            assignedTo: existingStage.assignedTo ?? defaultStage.assignedTo,
          };
        })
        .filter((stage) => stage) as ShootStage[];

      const normalizedStages = normalizeStageProgression(mergedStages);

      acc[shoot.id] = {
        shoot: shootWithDefaults,
        stages: normalizedStages,
      };
      return acc;
    },
    {} as Record<string, { shoot: Shoot; stages: ShootStage[] }>,
  );

  // Calculate progress for each shoot
  const getShootProgress = (stages: ShootStage[]) => {
    if (stages.length === 0) return 0;
    const completed = stages.filter(
      (stage) => stage.status === "completed",
    ).length;
    return Math.round((completed / STAGE_ORDER.length) * 100);
  };

  const getStatusIcon = (status: StageStatus) =>
    STATUS_ICONS[status] ?? STATUS_ICONS.not_started;

  const getProgressBar = (progress: number) => {
    const filledBlocks = Math.round((progress / 100) * 10);
    const emptyBlocks = 10 - filledBlocks;
    return "█".repeat(filledBlocks) + "░".repeat(emptyBlocks);
  };

  const getStatusColor = (status?: string) => {
    switch (status) {
      case "scheduled":
        return "bg-blue-100 text-blue-800 border-blue-200";
      case "completed":
        return "bg-green-100 text-green-800 border-green-200";
      case "cancelled":
        return "bg-red-100 text-red-800 border-red-200";
      case "postponed":
        return "bg-yellow-100 text-yellow-800 border-yellow-200";
      case "missed":
        return "bg-orange-100 text-orange-800 border-orange-200";
      default:
        return "bg-gray-100 text-gray-800 border-gray-200";
    }
  };

  const formatStatus = (status?: string) => {
    if (!status) return "Scheduled";
    return status.charAt(0).toUpperCase() + status.slice(1);
  };

  const getEffectiveStatus = (shoot: Shoot): string => {
    // If shoot is already completed, cancelled, or postponed, return that status
    if (
      shoot.status &&
      ["completed", "cancelled", "postponed"].includes(shoot.status)
    ) {
      return shoot.status;
    }

    // If shoot is scheduled (or has no status, defaulting to scheduled)
    // Check if the date has passed
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const shootDate = new Date(shoot.date);
    shootDate.setHours(0, 0, 0, 0);

    // If the shoot date is in the past and status is still scheduled, mark as missed
    if (shootDate < today && (shoot.status === "scheduled" || !shoot.status)) {
      return "missed";
    }

    // Otherwise return the original status or default to scheduled
    return shoot.status || "scheduled";
  };

  // Filter shoots based on completion status and status
  // Active shoots: progress < 100% AND not cancelled/missed/completed
  const activeShoots = Object.values(stagesByShoot)
    .filter(({ shoot, stages }) => {
      const progress = getShootProgress(stages);
      const effectiveStatus = getEffectiveStatus(shoot);
      // Exclude cancelled, missed, and fully completed shoots (100% progress AND status = completed)
      const isFullyCompleted =
        progress === 100 && effectiveStatus === "completed";
      return (
        !isFullyCompleted &&
        progress < 100 &&
        effectiveStatus !== "cancelled" &&
        effectiveStatus !== "missed"
      );
    })
    .sort(
      (a, b) =>
        new Date(a.shoot.date).getTime() - new Date(b.shoot.date).getTime(),
    );

  // Archived shoots: cancelled, missed, or fully completed (100% progress AND status = completed)
  const archivedShoots = Object.values(stagesByShoot)
    .filter(({ shoot, stages }) => {
      const progress = getShootProgress(stages);
      const effectiveStatus = getEffectiveStatus(shoot);
      const isFullyCompleted =
        progress === 100 && effectiveStatus === "completed";
      return (
        isFullyCompleted ||
        effectiveStatus === "cancelled" ||
        effectiveStatus === "missed"
      );
    })
    .sort(
      (a, b) =>
        new Date(b.shoot.date).getTime() - new Date(a.shoot.date).getTime(),
    );

  // Completed shoots: 100% progress AND status = completed (subset of archived)
  const completedShoots = archivedShoots.filter(({ shoot, stages }) => {
    const progress = getShootProgress(stages);
    const effectiveStatus = getEffectiveStatus(shoot);
    return progress === 100 && effectiveStatus === "completed";
  });

  return (
    <>
      <AlertDialog
        open={Boolean(pendingStatusChange)}
        onOpenChange={(open) => {
          if (!open && !updatingStage) {
            setPendingStatusChange(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pendingStatusChange
                ? `Mark ${pendingStatusChange.stageLabel} as ${
                    STATUS_LABELS[pendingStatusChange.nextStatus]
                  }?`
                : "Update Stage Status"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {pendingStatusChange ? (
                <span className="text-sm text-muted-foreground">
                  This will update the{" "}
                  <span className="font-medium text-gray-900">
                    {pendingStatusChange.stageLabel}
                  </span>{" "}
                  stage for{" "}
                  <span className="font-medium text-gray-900">
                    {pendingStatusChange.shootTitle}
                  </span>{" "}
                  to{" "}
                  <span className="font-medium text-gray-900">
                    {STATUS_LABELS[
                      pendingStatusChange.nextStatus
                    ].toLowerCase()}
                  </span>
                  . Team members will see the latest status on the pipeline.
                </span>
              ) : (
                "Update the stage status."
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={updatingStage}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={updatingStage || !pendingStatusChange}
              onClick={() => {
                if (pendingStatusChange) {
                  void performStageStatusUpdate(pendingStatusChange);
                }
              }}
            >
              {updatingStage ? (
                <span className="flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Updating
                </span>
              ) : (
                "Confirm"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <h2 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            {" "}
            {showArchived ? "" : "Shoot Pipeline Cards"}
          </h2>
          {!showArchived && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                // Navigate to archived shoots page
                if (clientId && teamId) {
                  // For client-specific archive, include clientId as query param
                  router.push(
                    `/teams/${teamId}/pipeline/archived?clientId=${clientId}`,
                  );
                } else if (teamId) {
                  router.push(`/teams/${teamId}/pipeline/archived`);
                } else {
                  // Fallback: try to get from URL
                  const currentPath = window.location.pathname;
                  const teamIdMatch = currentPath.match(/\/teams\/([^\/]+)/);
                  if (teamIdMatch) {
                    router.push(`/teams/${teamIdMatch[1]}/pipeline/archived`);
                  }
                }
              }}
            >
              <Archive className="h-4 w-4 mr-2" />
              Archive
            </Button>
          )}
        </div>

        {(showArchived ? archivedShoots : activeShoots).length === 0 ? (
          <Card>
            <CardContent className="text-center py-12">
              <Camera className="h-12 w-12 text-gray-400 mx-auto mb-4" />
              <p className="text-gray-500">
                {showArchived
                  ? "No archived shoots found."
                  : "No active shoots found."}
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-3 2xl:grid-cols-4 gap-6">
            {(showArchived ? archivedShoots : activeShoots).map(
              ({ shoot, stages }) => (
                <Card
                  key={shoot.id}
                  className="overflow-hidden flex flex-col py-0"
                >
                  <CardContent className="p-4">
                    <div className="space-y-4">
                      {/* Header */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex-1 min-w-0">
                          <h3 className="text-lg font-bold text-gray-900 flex items-center gap-2 truncate">
                            <Video className="h-5 w-5 flex-shrink-0" /> {shoot.title}
                          </h3>
                          <p className="text-sm text-gray-600">
                            {shoot.client.name}
                          </p>
                          <p className="text-xs text-gray-500">
                            {format(new Date(shoot.date), "MMM d, yyyy")}
                          </p>
                        </div>
                        <Badge
                          className={getStatusColor(getEffectiveStatus(shoot))}
                        >
                          {formatStatus(getEffectiveStatus(shoot))}
                        </Badge>
                      </div>

                      {/* Pipeline Stages */}
                      <div className="border-t border-b border-gray-200 py-3">
                        <div className="space-y-2">
                          {STAGE_ORDER.map((stageKey) => {
                            const stage = stages.find(
                              (s) => s.stage === stageKey,
                            );
                            const config =
                              STAGE_CONFIG[
                                stageKey as keyof typeof STAGE_CONFIG
                              ];
                            const statusIcon = stage
                              ? getStatusIcon(stage.status)
                              : { icon: Clock };
                            const dueDate = (() => {
                              const dateValue =
                                stage?.dueDate ||
                                deadlineDueDateMap[String(shoot.id)]?.[stageKey]
                                  ?.dueDate;
                              if (!dateValue) return "";
                              const date = new Date(dateValue);
                              return Number.isNaN(date.getTime())
                                ? ""
                                : format(date, "MMM d");
                            })();

                            return (
                              <div
                                key={stageKey}
                                className="flex items-center justify-between py-1.5 text-xs"
                              >
                                <div className="flex items-center gap-2 flex-1 min-w-0">
                                  <config.icon className="h-3.5 w-3.5 flex-shrink-0" />
                                  <span className="font-medium truncate">
                                    {config.label}
                                  </span>
                                </div>
                                <div className="flex items-center gap-2 text-gray-600 flex-shrink-0">
                                  <statusIcon.icon className={`h-3.5 w-3.5 ${statusIcon.className ?? ""}`} />
                                  {dueDate && (
                                    <span className="text-gray-500">
                                      {dueDate}
                                    </span>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      {/* Progress and Stage Controls */}
                      <div className="space-y-3">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-gray-700">
                            {getShootProgress(stages)}% Complete
                          </span>
                          <span className="font-mono text-[10px]">
                            {getProgressBar(getShootProgress(stages))}
                          </span>
                        </div>
                        {!showArchived &&
                          renderStageStatusSection(shoot, stages)}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ),
            )}
          </div>
        )}
      </div>

      {/* Completed Shoots Sheet */}
      <Sheet open={showCompletedSheet} onOpenChange={setShowCompletedSheet}>
        <SheetContent
          side="right"
          className="w-full sm:max-w-4xl overflow-y-auto"
        >
          <SheetHeader>
            <SheetTitle>Completed Shoots</SheetTitle>
            <SheetDescription>
              All shoots with 100% pipeline completion
            </SheetDescription>
          </SheetHeader>

          <div className="mt-6">
            {completedShoots.length === 0 ? (
              <Card>
                <CardContent className="text-center py-12">
                  <Camera className="h-12 w-12 text-gray-400 mx-auto mb-4" />
                  <p className="text-gray-500">No completed shoots found.</p>
                </CardContent>
              </Card>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-3 2xl:grid-cols-4 gap-6">
                {completedShoots.map(({ shoot, stages }) => (
                  <Card
                    key={shoot.id}
                    className="overflow-hidden flex flex-col py-0"
                  >
                    <CardContent className="p-4">
                      <div className="space-y-4">
                        {/* Header */}
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex-1 min-w-0">
                            <h3 className="text-lg font-bold text-gray-900 flex items-center gap-2 truncate">
                              <Video className="h-5 w-5 flex-shrink-0" /> {shoot.title}
                            </h3>
                            <p className="text-sm text-gray-600">
                              {shoot.client.name}
                            </p>
                            <p className="text-xs text-gray-500">
                              {format(new Date(shoot.date), "MMM d, yyyy")}
                            </p>
                          </div>
                          <Badge
                            className={getStatusColor(
                              getEffectiveStatus(shoot),
                            )}
                          >
                            {formatStatus(getEffectiveStatus(shoot))}
                          </Badge>
                        </div>

                        {/* Pipeline Stages */}
                        <div className="border-t border-b border-gray-200 py-3">
                          <div className="space-y-2">
                            {STAGE_ORDER.map((stageKey) => {
                              const stage = stages.find(
                                (s) => s.stage === stageKey,
                              );
                              const config =
                                STAGE_CONFIG[
                                  stageKey as keyof typeof STAGE_CONFIG
                                ];
                              const statusIcon = stage
                                ? getStatusIcon(stage.status)
                                : { icon: Clock };
                              const dueDate = (() => {
                                const dateValue =
                                  stage?.dueDate ||
                                  deadlineDueDateMap[String(shoot.id)]?.[
                                    stageKey
                                  ]?.dueDate;
                                if (!dateValue) return "";
                                const date = new Date(dateValue);
                                return Number.isNaN(date.getTime())
                                  ? ""
                                  : format(date, "MMM d");
                              })();

                              return (
                                <div
                                  key={stageKey}
                                  className="flex items-center justify-between py-1.5 text-xs"
                                >
                                  <div className="flex items-center gap-2 flex-1 min-w-0">
                                    <config.icon className="h-3.5 w-3.5 flex-shrink-0" />
                                    <span className="font-medium truncate">
                                      {config.label}
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-2 text-gray-600 flex-shrink-0">
                                    <statusIcon.icon className={`h-3.5 w-3.5 ${statusIcon.className ?? ""}`} />
                                    {dueDate && (
                                      <span className="text-gray-500">
                                        {dueDate}
                                      </span>
                                    )}
                                    {stage && stage.status === "completed" && (
                                      <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        className="h-6 px-2 text-[10px]"
                                        disabled={
                                          updatingStage || !canPerformActions
                                        }
                                        onClick={() =>
                                          canPerformActions &&
                                          requestStageReopen(
                                            shoot,
                                            stage,
                                            stages,
                                          )
                                        }
                                      >
                                        Reopen
                                      </Button>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>

                        {/* Progress and Stage Controls */}
                        <div className="space-y-3">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium text-gray-700">
                              {getShootProgress(stages)}% Complete
                            </span>
                            <span className="font-mono text-[10px]">
                              {getProgressBar(getShootProgress(stages))}
                            </span>
                          </div>
                          {renderStageStatusSection(shoot, stages)}
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
