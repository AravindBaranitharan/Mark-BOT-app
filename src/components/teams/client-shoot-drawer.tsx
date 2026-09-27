"use client";

import React, { useEffect, useLayoutEffect, useMemo, useState, useRef, useCallback } from "react";
import { logger } from "@/lib/logger";
import { useAblyChannel } from "@/contexts/ably-provider";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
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
import { Calendar as CalendarComponent } from "@/components/ui/calendar";
import { Button } from "@/components/ui/button";
import { format } from "date-fns";
import { toast } from "sonner";
import { toLocalISOString } from "@/lib/utils";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
  DragStartEvent,
  DragOverlay,
  Modifier,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  Calendar,
  CalendarIcon,
  Clock,
  Layers,
  Loader2,
  MapPin,
  Plus,
  Edit,
  Trash2,
  Upload,
  Play,
  Video as VideoIcon,
  GripVertical,
  Check,
  X,
  Lightbulb,
  MessageCircleQuestion,
  PenLine,
  FileText,
  Clapperboard,
  Scissors,
  Send,
  type LucideIcon,
} from "lucide-react";
import { SOCIAL_MEDIA_TEAM_ID } from "@/lib/constants/social-media";
import {
  ClientApprovalBadge,
  ClientApprovalNote,
  confirmPostingReel,
  type ClientApprovalStatus,
} from "@/components/teams/client-approval-badge";

interface ClientShootDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  shootId: string | null;
}

interface DrawerStage {
  id: string;
  stage: string;
  status?: string | null;
  dueDate?: string | null;
  completedAt?: string | null;
  notes?: string | null;
  assignedTo?: {
    id: string;
    name: string | null;
    email: string | null;
  } | null;
}

interface DrawerShoot {
  id: string;
  title: string;
  date: string;
  location?: string | null;
  status?: string | null;
  shootType?: string | null;
  duration?: string | null;
  timeSlot?: string | null;
  client?: {
    id: string;
    name: string | null;
  } | null;
  team?: {
    id: string;
    name: string | null;
    color?: string | null;
  } | null;
  shootStages?: DrawerStage[];
}

interface DrawerReel {
  id: string;
  topics: string;
  writersName?: string | null;
  videoEditor?: string | null;
  videoStatus?: string | null;
  completedDate?: string | null;
  qc?: string | null;
  deliveredDate?: string | null;
  postedDate?: string | null;
  postedBy?: string | null;
  shootDate?: string | null;
  link?: string | null;
  displayOrder?: number | null;
  createdAt?: string | null;
  clientApprovalStatus?: ClientApprovalStatus;
  clientApprovalNote?: string | null;
  videoAssetId?: string | null;
  videoAsset?: {
    id: string;
    name: string;
    fileSize: number;
    mimeType: string;
  } | null;
}

interface DrawerTopic {
  id: string;
  name: string;
  shootId: string;
  clientApprovalStatus?: ClientApprovalStatus;
  clientApprovalNote?: string | null;
}

type VideoStatus =
  | "not_started"
  | "in_editing"
  | "stashed"
  | "in_qc"
  | "completed"
  | "posted";

interface TeamMember {
  id: string;
  name: string;
  email: string;
  position?: string;
  isActive?: boolean;
}

/** Positions used for Video Editor dropdown – fetch all active staff with these titles. */
const VIDEO_EDITOR_POSITIONS = [
  "Video Editing Head",
  "Executive Video Editor",
] as const;

interface StaffForDropdown {
  id: string;
  name: string;
  position?: string | null;
  isActive?: boolean | null;
}

const VIDEO_STATUS_OPTIONS: Array<{ value: VideoStatus; label: string }> = [
  { value: "not_started", label: "Not Started" },
  { value: "in_editing", label: "In Editing" },
  { value: "stashed", label: "Stashed" },
  { value: "in_qc", label: "In QC" },
  { value: "completed", label: "Completed" },
  { value: "posted", label: "Posted" },
];

const normalizeVideoStatusValue = (
  status?: string | null
): VideoStatus | undefined => {
  if (!status) return undefined;
  const lower = status.toLowerCase();
  const direct = VIDEO_STATUS_OPTIONS.find((option) => option.value === lower);
  if (direct) return direct.value;
  return undefined;
};

interface DrawerDeadline {
  id?: string;
  title?: string | null;
  type?: string | null;
  dueDate?: string | Date | null;
  status?: string | null;
  shootId?: string | null;
  teamId?: string | null;
  clientId?: string | null;
  metadata?: Record<string, any> | null;
  shoot?: {
    id?: string | null;
  } | null;
}

const formatDateValue = (value?: string | null) => {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "—";
  }
  return format(date, "MMM dd, yyyy");
};

const formatStatusLabel = (status?: string | null) => {
  if (!status) return "Unknown";
  return status
    .replace(/_/g, " ")
    .split(" ")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");
};

const getTimeLabel = (shoot?: DrawerShoot | null) => {
  if (!shoot) return "TBD";
  if (shoot.duration === "full") return "Full Day";
  if (shoot.duration === "half") {
    if (shoot.timeSlot === "forenoon") return "Forenoon";
    if (shoot.timeSlot === "afternoon") return "Afternoon";
  }
  return "TBD";
};

const getStatusBadgeClass = (status: string) => {
  switch (status.toLowerCase()) {
    case "completed":
      return "bg-green-100 text-green-800";
    case "in_progress":
    case "scheduled":
      return "bg-blue-100 text-blue-800";
    case "cancelled":
      return "bg-red-100 text-red-800";
    case "postponed":
      return "bg-yellow-100 text-yellow-800";
    case "missed":
      return "bg-orange-100 text-orange-800";
    default:
      return "bg-gray-100 text-gray-800";
  }
};

const PIPELINE_STAGE_ORDER = [
  "topics_planning",
  "client_approval_topics",
  "script_writing",
  "client_approval_script",
  "shooting",
  "editing",
  "delivery",
] as const;

const PIPELINE_STAGE_CONFIG: Record<
  (typeof PIPELINE_STAGE_ORDER)[number],
  { label: string; icon: LucideIcon }
> = {
  topics_planning: { label: "Topics Planning", icon: Lightbulb },
  client_approval_topics: { label: "Topics Approval", icon: MessageCircleQuestion },
  script_writing: { label: "Script Writing", icon: PenLine },
  client_approval_script: { label: "Script Approval", icon: FileText },
  shooting: { label: "Shoot", icon: Clapperboard },
  editing: { label: "Editing", icon: Scissors },
  delivery: { label: "Delivery", icon: Send },
};

const STATUS_PRIORITY = {
  blocked: 0,
  not_started: 1,
  in_progress: 2,
  completed: 3,
} as const;

export function ClientShootDrawer({
  open,
  onOpenChange,
  shootId,
}: ClientShootDrawerProps) {
  const [shoot, setShoot] = useState<DrawerShoot | null>(null);
  const [reels, setReels] = useState<DrawerReel[]>([]);
  const [allReels, setAllReels] = useState<DrawerReel[]>([]);
  const [deadlines, setDeadlines] = useState<DrawerDeadline[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [topicInput, setTopicInput] = useState<string>("");
  const [editingTopicId, setEditingTopicId] = useState<string | null>(null);
  const [editingTopicValue, setEditingTopicValue] = useState<string>("");
  const [editedData, setEditedData] = useState<Record<string, string>>({});
  const [isAutoSaving, setIsAutoSaving] = useState(false);
  const [isEditMode, setIsEditMode] = useState(false);
  const [reelOrder, setReelOrder] = useState<string[]>([]);
  const [activeReelId, setActiveReelId] = useState<string | null>(null);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [reelToDelete, setReelToDelete] = useState<string | null>(null);
  const [uploadingReelId, setUploadingReelId] = useState<string | null>(null);
  const videoInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([]);
  const [videoEditorsList, setVideoEditorsList] = useState<StaffForDropdown[]>(
    []
  );
  const [socialMediaManagers, setSocialMediaManagers] = useState<TeamMember[]>(
    []
  );
  const [shootTopicsList, setShootTopicsList] = useState<DrawerTopic[]>([]);
  const [autoSaveTimeout, setAutoSaveTimeout] = useState<NodeJS.Timeout | null>(
    null
  );

  // Ref to track scroll container for preserving scroll position during auto-save
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  // Ref to store scroll position that should be restored after updates
  const scrollPositionToRestoreRef = useRef<number | null>(null);
  const fetchReelsRef = useRef<((preserveScroll?: boolean) => Promise<void>) | null>(null);

  // DnD sensors
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  // Load team members
  useEffect(() => {
    const loadTeamMembers = async () => {
      if (!shoot?.team?.id) return;
      try {
        const response = await fetch(`/api/teams/${shoot.team.id}/members`);
        if (response.ok) {
          const result = await response.json();
          setTeamMembers(result.data || []);
        }
      } catch (error) {
        logger.error("Failed to load team members:", error);
      }
    };

    if (open && shoot?.team?.id) {
      loadTeamMembers();
    }
  }, [open, shoot?.team?.id]);

  // Load video editors from all staff (not team-specific)
  useEffect(() => {
    const loadWriterAndEditorStaff = async () => {
      try {
        const response = await fetch("/api/staff");
        if (!response.ok) {
          setVideoEditorsList([]);
          return;
        }
        const result = await response.json();
        const staff: StaffForDropdown[] = result.data ?? [];
        const active = staff.filter((s: StaffForDropdown) => s.isActive !== false);
        const pos = (p: string) => (p || "").trim().toLowerCase();
        const editors = active.filter((s) =>
          VIDEO_EDITOR_POSITIONS.some(
            (title) => pos(s.position) === pos(title)
          )
        );
        setVideoEditorsList(editors);
      } catch (error) {
        logger.error("Failed to load writer/editor staff:", error);
        setVideoEditorsList([]);
      }
    };

    if (open) {
      loadWriterAndEditorStaff();
    }
  }, [open]);

  // Load Social Media Managers
  useEffect(() => {
    const loadSocialMediaManagers = async () => {
      try {
        const response = await fetch(
          `/api/teams/${SOCIAL_MEDIA_TEAM_ID}/members`
        );
        if (response.ok) {
          const result = await response.json();
          setSocialMediaManagers(result.data || []);
        } else {
          logger.error(
            "Failed to load social media managers:",
            await response.text()
          );
          setSocialMediaManagers([]);
        }
      } catch (error) {
        logger.error("Failed to load social media managers:", error);
        setSocialMediaManagers([]);
      }
    };

    if (open) {
      loadSocialMediaManagers();
    }
  }, [open]);

  useEffect(() => {
    if (!open || !shootId) {
      setShoot(null);
      setReels([]);
      setAllReels([]);
      setDeadlines([]);
      setShootTopicsList([]);
      setError(null);
      setLoading(false);
      setTopicInput("");
      setEditingTopicId(null);
      setEditedData({});
      setReelOrder([]);
      return;
    }

    let cancelled = false;

    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const [shootRes, reelsRes, topicsRes] = await Promise.all([
          fetch(`/api/shoots/${shootId}`),
          fetch(`/api/reels?shootId=${shootId}`),
          fetch(`/api/topics?shootId=${shootId}`),
        ]);

        if (!shootRes.ok) {
          const details = await shootRes.json().catch(() => ({}));
          throw new Error(details?.error || "Failed to load shoot details");
        }
        const shootJson = await shootRes.json();
        if (!shootJson?.success) {
          throw new Error(shootJson?.error || "Failed to load shoot details");
        }

        if (!reelsRes.ok) {
          const details = await reelsRes.json().catch(() => ({}));
          throw new Error(details?.error || "Failed to load reels");
        }
        const reelsJson = await reelsRes.json();
        const topicsJson = topicsRes.ok ? await topicsRes.json().catch(() => null) : null;
        const topicsData = topicsJson?.success && Array.isArray(topicsJson?.data)
          ? topicsJson.data.map((t: DrawerTopic) => ({ id: t.id, name: t.name, shootId: t.shootId, clientApprovalStatus: t.clientApprovalStatus ?? null, clientApprovalNote: t.clientApprovalNote ?? null }))
          : [];

        let deadlinesData: DrawerDeadline[] = [];
        if (shootJson?.data?.teamId) {
          const deadlinesRes = await fetch(
            `/api/deadlines?teamId=${shootJson.data.teamId}`
          );
          if (deadlinesRes.ok) {
            const deadlinesJson = await deadlinesRes.json();
            deadlinesData = (deadlinesJson?.data ?? []).filter(
              (deadline: DrawerDeadline) => {
                if (!deadline) return false;
                if (deadline.shootId && String(deadline.shootId) === shootId) {
                  return true;
                }
                if (
                  deadline.metadata?.shootId &&
                  String(deadline.metadata.shootId) === shootId
                ) {
                  return true;
                }
                if (
                  deadline.shoot?.id &&
                  String(deadline.shoot.id) === shootId
                ) {
                  return true;
                }
                return false;
              }
            );
          }
        }

        if (!cancelled) {
          setShoot(shootJson.data);
          const reelsData = reelsJson?.data ?? [];
          setReels(reelsData);
          setAllReels(reelsData);
          setDeadlines(deadlinesData);
          setShootTopicsList(topicsData);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Unable to load shoot details."
          );
          setShoot(null);
          setReels([]);
          setAllReels([]);
          setDeadlines([]);
          setShootTopicsList([]);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    load();

    return () => {
      cancelled = true;
    };
  }, [open, shootId]);

  const summaryDetails = useMemo(
    () => [
      {
        label: "Date",
        value: formatDateValue(shoot?.date),
        icon: Calendar,
      },
      {
        label: "Time",
        value: getTimeLabel(shoot),
        icon: Clock,
      },
      {
        label: "Status",
        value: shoot ? formatStatusLabel(shoot.status) : "—",
        badge: true,
      },
      {
        label: "Location",
        value: shoot?.location || "TBD",
        icon: MapPin,
      },
      {
        label: "Client",
        value: shoot?.client?.name || "—",
      },
      {
        label: "Team",
        value: shoot?.team?.name || "—",
      },
    ],
    [shoot]
  );

  const normalizeStageKey = (value?: string | null) => {
    if (!value) return "";
    const normalized = value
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

  const normalizeDeadlineType = (deadline: DrawerDeadline | undefined) => {
    if (!deadline) return "";
    const combined = `${deadline.type ?? ""} ${deadline.title ?? ""}`
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/_+/g, "_")
      .replace(/^_|_$/g, "");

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

  const getDeadlineTime = (deadline: DrawerDeadline) => {
    const dueDate = deadline.dueDate ? new Date(deadline.dueDate) : undefined;
    return dueDate?.getTime() ?? Number.POSITIVE_INFINITY;
  };

  const toIsoString = (value?: string | Date | null) => {
    if (!value) return undefined;
    const date = typeof value === "string" ? new Date(value) : value;
    if (Number.isNaN(date.getTime())) return undefined;
    // Use local timezone (IST) instead of UTC
    return toLocalISOString(date);
  };

  const deadlinesByStage = useMemo(() => {
    const map = new Map<string, string>();
    deadlines.forEach((deadline) => {
      const stageKey = normalizeDeadlineType(deadline);
      if (!stageKey) return;
      const dueDateIso = toIsoString(deadline.dueDate);
      if (!dueDateIso) return;
      const time = getDeadlineTime(deadline);
      const existing = map.get(stageKey);
      if (!existing) {
        map.set(stageKey, dueDateIso);
        return;
      }
      const existingTime = new Date(existing).getTime();
      if (time < existingTime) {
        map.set(stageKey, dueDateIso);
      }
    });
    return map;
  }, [deadlines]);

  const normalizeStageStatus = (status?: string | null) => {
    const value = (status || "").toLowerCase();
    if (
      value === "in-progress" ||
      value === "in_progress" ||
      value === "in progress"
    )
      return "in_progress";
    if (value === "completed") return "completed";
    if (value === "blocked") return "blocked";
    if (value === "not_started" || value === "not started")
      return "not_started";
    return "not_started";
  };

  const pipelineStages = useMemo(() => {
    const stageMap = new Map<string, DrawerStage>();
    const shootIdForStage = shoot?.id ?? "unknown-shoot";

    (shoot?.shootStages ?? []).forEach((stage, index) => {
      const key = normalizeStageKey(stage.stage);
      if (!key) return;

      const normalizedStage: DrawerStage = {
        ...stage,
        id: stage.id ?? `${shootIdForStage}-${key}-${index}`,
        stage: key,
        status: stage?.status ?? "not_started",
        dueDate: toIsoString(stage?.dueDate),
        completedAt: toIsoString(stage?.completedAt),
      };

      const normalizedStatus = normalizeStageStatus(normalizedStage.status);
      normalizedStage.status = normalizedStatus;

      const existing = stageMap.get(key);
      if (!existing) {
        stageMap.set(key, normalizedStage);
        return;
      }

      const existingStatus = normalizeStageStatus(existing.status);

      if (
        STATUS_PRIORITY[normalizedStatus as keyof typeof STATUS_PRIORITY] >=
          STATUS_PRIORITY[existingStatus as keyof typeof STATUS_PRIORITY]
      ) {
        stageMap.set(key, {
          ...normalizedStage,
          status: normalizedStatus,
        });
      }
    });

    return PIPELINE_STAGE_ORDER.map((key) => {
      const stage = stageMap.get(key);
      const config = PIPELINE_STAGE_CONFIG[key];
      return {
        key,
        stage,
        label: config.label,
        icon: config.icon,
        status: normalizeStageStatus(stage?.status),
        dueDate: stage?.dueDate || deadlinesByStage.get(key),
        completedAt: stage?.completedAt,
      };
    });
  }, [shoot?.shootStages, shoot?.id, deadlinesByStage]);

  const currentStageKey = useMemo(() => {
    const active =
      pipelineStages.find((stage) => stage.status === "in_progress") ??
      pipelineStages.find((stage) => stage.status !== "completed");
    return active?.key ?? pipelineStages[pipelineStages.length - 1]?.key;
  }, [pipelineStages]);

  // Restore scroll position after state updates - use useLayoutEffect for synchronous restoration
  useLayoutEffect(() => {
    if (scrollPositionToRestoreRef.current !== null) {
      const scrollContainer = scrollContainerRef.current;
      if (scrollContainer) {
        // Restore immediately in layout phase before paint
        const savedPosition = scrollPositionToRestoreRef.current;
        scrollPositionToRestoreRef.current = null;
        
        // Use requestAnimationFrame to ensure DOM has fully updated
        requestAnimationFrame(() => {
          if (scrollContainer) {
            scrollContainer.scrollTop = savedPosition;
          }
        });
      }
    }
  }, [allReels, reels]); // Restore scroll whenever reels state changes

  // Fetch reels function with scroll position preservation
  const fetchReels = async (preserveScroll: boolean = false) => {
    if (!shootId) return;
    
    // Capture scroll position before update if preserving
    if (preserveScroll) {
      const scrollContainer = scrollContainerRef.current;
      scrollPositionToRestoreRef.current = scrollContainer?.scrollTop ?? 0;
    }
    
    try {
      const response = await fetch(`/api/reels?shootId=${shootId}`);
      if (response.ok) {
        const result = await response.json();
        const reelsData = result.data || [];
        
        // Preserve existing order when updating
        setAllReels((prevReels) => {
          // If we have an existing order, preserve it
          setReelOrder((prevOrder) => {
            if (prevOrder.length > 0 && prevReels.length > 0) {
              // Preserve existing order, add any new reels to the end
              const newReelIds = new Set(reelsData.map((r: DrawerReel) => r.id));
              const orderedIds = prevOrder.filter((id) => newReelIds.has(id));
              const newReels = reelsData.filter((r: DrawerReel) => !prevOrder.includes(r.id));
              
              // Sort new reels by creation time
              newReels.sort((a: DrawerReel, b: DrawerReel) => {
                const aTime = a.createdAt ? new Date(a.createdAt).getTime() : 0;
                const bTime = b.createdAt ? new Date(b.createdAt).getTime() : 0;
                return aTime - bTime;
              });
              
              return [...orderedIds, ...newReels.map((r: DrawerReel) => r.id)];
            }
            // Initial load - will be set by useEffect
            return prevOrder;
          });
          
          return reelsData;
        });
        
        setReels(reelsData);
      }
    } catch (error) {
      logger.error("Failed to fetch reels:", error);
    }
  };
  fetchReelsRef.current = fetchReels;

  // Normalize raw reel from API/Ably to DrawerReel shape
  const normalizeReel = useCallback((raw: any): DrawerReel => {
    if (!raw?.id) return raw;
    return {
      id: raw.id,
      topics: raw.topics ?? "",
      writersName: raw.writersName ?? null,
      videoEditor: raw.videoEditor ?? null,
      videoStatus: raw.videoStatus ?? null,
      completedDate: raw.completedDate ?? null,
      qc: raw.qc ?? null,
      deliveredDate: raw.deliveredDate ?? null,
      postedDate: raw.postedDate ?? null,
      postedBy: raw.postedBy ?? null,
      shootDate: raw.shootDate ?? null,
      link: raw.link ?? null,
      displayOrder: raw.displayOrder ?? null,
      createdAt: raw.createdAt ?? null,
      clientApprovalStatus: raw.clientApprovalStatus ?? null,
      clientApprovalNote: raw.clientApprovalNote ?? null,
      videoAssetId: raw.videoAssetId ?? null,
      videoAsset: raw.videoAsset ?? null,
    };
  }, []);

  // Dedupe reels by id (keep last occurrence) to avoid duplicates from optimistic + Ably race
  const dedupeReelsById = useCallback((list: DrawerReel[]): DrawerReel[] => {
    const byId = new Map<string, DrawerReel>();
    list.forEach((r) => r?.id != null && byId.set(r.id, r));
    return Array.from(byId.values());
  }, []);

  // Merge Ably reel updates into state instead of full refetch (prevents drawer refresh/flash)
  const handleReelRealtime = useCallback(
    (data: { reel?: any; reelId?: string; action?: string }) => {
      const action = data.action;
      const raw = data.reel;
      const reelId = data.reelId ?? raw?.id;

      if (action === "deleted" && reelId) {
        setAllReels((prev) => dedupeReelsById(prev.filter((r) => r.id !== reelId)));
        setReels((prev) => dedupeReelsById(prev.filter((r) => r.id !== reelId)));
        setReelOrder((prev) => prev.filter((id) => id !== reelId));
        return;
      }

      if (action === "created" && raw?.id) {
        const reel = normalizeReel(raw);
        setAllReels((prev) => {
          const next = prev.some((r) => r.id === reel.id)
            ? prev.map((r) => (r.id === reel.id ? reel : r))
            : [...prev, reel];
          return dedupeReelsById(next);
        });
        setReels((prev) => {
          const next = prev.some((r) => r.id === reel.id)
            ? prev.map((r) => (r.id === reel.id ? reel : r))
            : [...prev, reel];
          return dedupeReelsById(next);
        });
        setReelOrder((prev) => {
          if (prev.includes(reel.id)) return prev;
          return [...prev, reel.id];
        });
        return;
      }

      if ((action === "updated" || !action) && raw?.id) {
        const reel = normalizeReel(raw);
        setAllReels((prev) =>
          dedupeReelsById(prev.map((r) => (r.id === reel.id ? reel : r)))
        );
        setReels((prev) =>
          dedupeReelsById(prev.map((r) => (r.id === reel.id ? reel : r)))
        );
      }
    },
    [normalizeReel, dedupeReelsById],
  );

  useAblyChannel(
    open && shootId ? `reels:shoot:${shootId}` : "",
    handleReelRealtime,
  );

  // Refetch shoot topics when API publishes topics:shoot:${shootId}.
  const refetchShootTopics = useCallback(async () => {
    if (!shootId) return;
    try {
      const res = await fetch(`/api/topics?shootId=${shootId}`);
      const data = await res.json();
      if (data?.success && Array.isArray(data.data)) {
        setShootTopicsList(data.data.map((t: DrawerTopic) => ({ id: t.id, name: t.name, shootId: t.shootId, clientApprovalStatus: t.clientApprovalStatus ?? null, clientApprovalNote: t.clientApprovalNote ?? null })));
      }
    } catch (err) {
      logger.error("Failed to refetch shoot topics:", err);
    }
  }, [shootId]);
  useAblyChannel(
    open && shootId ? `topics:shoot:${shootId}` : "",
    refetchShootTopics,
  );

  // Refetch the shoot (its pipeline stages in particular) when the API
  // publishes shoots:${shootId} — e.g. adding a reel moves the Editing stage.
  const refetchShootStages = useCallback(async () => {
    if (!shootId) return;
    try {
      const res = await fetch(`/api/shoots/${shootId}`);
      const data = await res.json();
      if (data?.success && data.data) {
        setShoot(data.data);
      }
    } catch (err) {
      logger.error("Failed to refetch shoot stages:", err);
    }
  }, [shootId]);
  useAblyChannel(
    open && shootId ? `shoots:${shootId}` : "",
    refetchShootStages,
  );

  // Initialize reel order only once when reels are first loaded
  useEffect(() => {
    if (allReels.length > 0 && reelOrder.length === 0) {
      const hasDisplayOrder = allReels.some(
        (reel) => reel.displayOrder != null
      );
      if (hasDisplayOrder) {
        const sortedReels = [...allReels].sort((a, b) => {
          const aOrder = a.displayOrder ?? Infinity;
          const bOrder = b.displayOrder ?? Infinity;
          if (aOrder !== bOrder) return aOrder - bOrder;
          const aTime = a.createdAt ? new Date(a.createdAt).getTime() : 0;
          const bTime = b.createdAt ? new Date(b.createdAt).getTime() : 0;
          return aTime - bTime;
        });
        setReelOrder(sortedReels.map((r) => r.id));
      } else {
        const sortedReels = [...allReels].sort((a, b) => {
          const aTime = a.createdAt ? new Date(a.createdAt).getTime() : 0;
          const bTime = b.createdAt ? new Date(b.createdAt).getTime() : 0;
          return aTime - bTime;
        });
        setReelOrder(sortedReels.map((r) => r.id));
      }
    }
  // allReels identity omitted; length + reelOrder.length used to avoid re-sort on every SSE update
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allReels.length, reelOrder.length]);

  // Display reels with proper ordering - always use reelOrder if it exists to preserve order
  const displayReels = useMemo(() => {
    // Always use reelOrder if it exists - this preserves order during updates
    if (reelOrder.length > 0) {
      const reelsMap = new Map(allReels.map((r) => [r.id, r]));
      const orderedReels = reelOrder
        .map((id) => reelsMap.get(id))
        .filter((r): r is DrawerReel => r !== undefined);
      
      // Add any reels that aren't in the order (newly added reels)
      const orderedIds = new Set(reelOrder);
      const unorderedReels = allReels.filter((r) => !orderedIds.has(r.id));
      
      // Sort unordered reels by creation time and append them
      const sortedUnordered = unorderedReels.sort((a, b) => {
        const aTime = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const bTime = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        return aTime - bTime;
      });
      
      return [...orderedReels, ...sortedUnordered];
    }
    
    // Fallback: Check if reels have displayOrder from database
    const hasDisplayOrder = allReels.some((reel) => reel.displayOrder != null);
    if (hasDisplayOrder) {
      return [...allReels].sort((a, b) => {
        const aOrder = a.displayOrder ?? Infinity;
        const bOrder = b.displayOrder ?? Infinity;
        if (aOrder !== bOrder) return aOrder - bOrder;
        const aTime = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const bTime = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        return aTime - bTime;
      });
    }
    
    // Otherwise, sort by creation time
    return [...allReels].sort((a, b) => {
      const aTime = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const bTime = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return aTime - bTime;
    });
  }, [allReels, reelOrder]);

  // Handler functions
  const handleAddRow = async () => {
    if (!shoot) return;
    const topicName = topicInput.trim();
    try {
      setIsAutoSaving(true);
      const reelData = {
        shootId: shoot.id,
        shootDate: shoot.date,
        topics: topicName || "",
        writersName: undefined,
        videoEditor: undefined,
        videoStatus: "not_started",
        completedDate: undefined,
        qc: undefined,
        deliveredDate: undefined,
        postedBy: undefined,
        postedDate: undefined,
        link: undefined,
      };
      const createResponse = await fetch("/api/reels", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reels: [reelData],
          shootId: shoot.id,
          teamId: shoot.team?.id,
        }),
      });
      if (createResponse.ok) {
        const result = await createResponse.json();
        const created = result?.data?.[0];
        if (created?.id) {
          const reel = normalizeReel(created);
          setAllReels((prev) => {
            const exists = prev.some((r) => r.id === reel.id);
            if (exists) return prev.map((r) => (r.id === reel.id ? reel : r));
            return [...prev, reel];
          });
          setReels((prev) => {
            const exists = prev.some((r) => r.id === reel.id);
            if (exists) return prev.map((r) => (r.id === reel.id ? reel : r));
            return [...prev, reel];
          });
          setReelOrder((prev) =>
            prev.includes(reel.id) ? prev : [...prev, reel.id],
          );
        }
        setTopicInput("");
        toast.success("Row added successfully");
        // Adding a reel moves the shoot's Editing pipeline stage; pull the
        // updated stage list in for this viewer immediately (realtime
        // subscribers get it via the shoots:${shootId} publish too).
        refetchShootStages();
      } else {
        const errorData = await createResponse.json();
        toast.error(errorData.error || "Failed to add row");
      }
    } catch (error) {
      logger.error("Failed to add row:", error);
      toast.error("Failed to add row");
    } finally {
      setIsAutoSaving(false);
    }
  };

  const handleValueChange = async (
    rowId: string,
    field: string,
    value: string
  ) => {
    // Warn before posting a video the client asked changes on (UI-only gate)
    if (field === "videoStatus" && value === "posted") {
      const target = allReels.find((r) => r.id === rowId);
      if (
        target?.videoStatus !== "posted" &&
        !confirmPostingReel(target?.clientApprovalStatus)
      ) {
        return;
      }
    }

    // Preserve scroll position before any state updates
    const scrollContainer = scrollContainerRef.current;
    if (scrollContainer) {
      scrollPositionToRestoreRef.current = scrollContainer.scrollTop;
    }

    // Optimistically update local state immediately for seamless UI
    // This update happens synchronously before the API call
    setAllReels((prevReels) =>
      prevReels.map((reel) =>
        reel.id === rowId
          ? {
              ...reel,
              [field]: value === "" ? null : value,
            }
          : reel
      )
    );

    setEditedData((prev) => ({
      ...prev,
      [`${rowId}_${field}`]: value,
    }));

    try {
      setIsAutoSaving(true);
      const currentReel = allReels.find((r) => r.id === rowId);
      if (!currentReel) return;
      let updateValue: string | null | undefined;
      if (value === "") {
        updateValue = null;
      } else if (value) {
        updateValue = value;
      } else {
        updateValue = undefined;
      }
      const updateData = {
        id: rowId,
        [field]: updateValue,
      };
      const updateResponse = await fetch(`/api/reels`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reels: [updateData],
          teamId: shoot?.team?.id || undefined,
        }),
      });
      
      const responseData = await updateResponse.json();
      
      if (updateResponse.ok && responseData.success) {
        // Verify the save was successful
        // Clear this field from editedData since it's now saved
        setEditedData((prev) => {
          const updated = { ...prev };
          delete updated[`${rowId}_${field}`];
          return updated;
        });
        
        // No need to refetch - optimistic update is already in place
        // This prevents flicker and maintains smooth UI
      } else {
        // On error, revert optimistic update
        setAllReels((prevReels) =>
          prevReels.map((reel) =>
            reel.id === rowId ? currentReel : reel
          )
        );
        const errorMessage = responseData.error || "Failed to update";
        logger.error("Failed to save reel update:", errorMessage, responseData);
        toast.error(errorMessage);
      }
    } catch (error) {
      // On error, revert optimistic update
      const originalReel = allReels.find((r) => r.id === rowId);
      if (originalReel) {
        setAllReels((prevReels) =>
          prevReels.map((reel) =>
            reel.id === rowId ? originalReel : reel
          )
        );
      }
      logger.error("Failed to update reel:", error);
      toast.error("Failed to save. Please try again.");
    } finally {
      setIsAutoSaving(false);
    }
  };

  const handleDateChange = (
    rowId: string,
    field: string,
    date: Date | undefined
  ) => {
    handleValueChange(rowId, field, date ? format(date, "yyyy-MM-dd") : "");
  };

  const applyReelPatch = (reelId: string, patch: Partial<DrawerReel>) => {
    setAllReels((prev) =>
      prev.map((r) => (r.id === reelId ? { ...r, ...patch } : r)),
    );
    setReels((prev) =>
      prev.map((r) => (r.id === reelId ? { ...r, ...patch } : r)),
    );
  };

  const handleUploadVideo = async (reelId: string, file: File) => {
    setUploadingReelId(reelId);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch(`/api/reels/${reelId}/video`, {
        method: "POST",
        body: formData,
      });
      const result = await res.json();
      if (!res.ok || !result.success) {
        toast.error(result.error || "Failed to upload video");
        return;
      }
      applyReelPatch(reelId, {
        videoAssetId: result.data.videoAssetId,
        videoAsset: result.data.videoAsset,
      });
      toast.success("Video uploaded");
    } catch (error) {
      logger.error("Failed to upload reel video:", error);
      toast.error("Failed to upload video");
    } finally {
      setUploadingReelId(null);
    }
  };

  const handleRemoveVideo = async (reelId: string) => {
    setUploadingReelId(reelId);
    try {
      const res = await fetch(`/api/reels/${reelId}/video`, { method: "DELETE" });
      const result = await res.json();
      if (!res.ok || !result.success) {
        toast.error(result.error || "Failed to remove video");
        return;
      }
      applyReelPatch(reelId, { videoAssetId: null, videoAsset: null });
      toast.success("Video removed");
    } catch (error) {
      logger.error("Failed to remove reel video:", error);
      toast.error("Failed to remove video");
    } finally {
      setUploadingReelId(null);
    }
  };

  const handlePlayVideo = async (assetId: string) => {
    try {
      const res = await fetch(`/api/assets/${assetId}/download?inline=true&t=${Date.now()}`, {
        cache: "no-store",
      });
      const result = await res.json();
      if (!res.ok || !result.success || !result.url) {
        toast.error("Failed to open video");
        return;
      }
      window.open(result.url, "_blank", "noopener,noreferrer");
    } catch (error) {
      logger.error("Failed to open reel video:", error);
      toast.error("Failed to open video");
    }
  };

  const handleDeleteRow = (reelId: string) => {
    setReelToDelete(reelId);
    setDeleteConfirmOpen(true);
  };

  const confirmDeleteRow = () => {
    if (!reelToDelete || !shoot) return;

    const reelId = reelToDelete;

    // Store previous state for rollback
    const previousReels = [...allReels];
    const previousReelsState = [...reels];
    const previousReelOrder = [...reelOrder];

    // Update UI immediately (optimistic update)
    setAllReels((prev) => prev.filter((reel) => reel.id !== reelId));
    setReels((prev) => prev.filter((reel) => reel.id !== reelId));

    // Remove from reelOrder if it exists
    setReelOrder((prev) => prev.filter((id) => id !== reelId));

    // Close dialog immediately
    setDeleteConfirmOpen(false);
    setReelToDelete(null);

    // Delete from database in the background (non-blocking)
    fetch(`/api/reels`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reelIds: [reelId] }),
    })
      .then((deleteResponse) => {
        if (!deleteResponse.ok) {
          return deleteResponse.json().then((errorData) => {
            throw new Error(errorData.error || "Failed to delete reel");
          });
        }
        // Show success toast only after successful deletion
        toast.success("Row deleted successfully");
        // No refetch - state already updated optimistically; Ably will merge if needed
      })
      .catch((error) => {
        logger.error("Failed to delete reel:", error);
        toast.error(
          error instanceof Error ? error.message : "Failed to delete reel"
        );
        // Revert the optimistic update on error
        setAllReels(previousReels);
        setReels(previousReelsState);
        setReelOrder(previousReelOrder);
      });
  };

  const handleDragStart = (event: DragStartEvent) => {
    setActiveReelId(event.active.id as string);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveReelId(null);
    if (!over || active.id === over.id || !shoot) return;
    const oldIndex = reelOrder.indexOf(active.id as string);
    const newIndex = reelOrder.indexOf(over.id as string);
    if (oldIndex === -1 || newIndex === -1) return;

    // Store previous state for rollback
    const previousOrder = [...reelOrder];
    const previousReels = [...allReels];

    const newOrder = arrayMove(reelOrder, oldIndex, newIndex);

    // Update state immediately for instant visual feedback
    setReelOrder(newOrder);

    // Optimistically update allReels with new displayOrder values
    const updatedReels = allReels.map((reel) => {
      const orderIndex = newOrder.indexOf(reel.id);
      return {
        ...reel,
        displayOrder: orderIndex !== -1 ? orderIndex + 1 : null,
      };
    });
    setAllReels(updatedReels);

    // Save order to database in the background (non-blocking)
    const updates = newOrder.map((reelId, index) => ({
      id: reelId,
      displayOrder: index + 1,
    }));

    fetch("/api/reels", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        reels: updates,
        teamId: shoot.team?.id || null,
      }),
    })
      .then((response) => {
        if (!response.ok) {
          throw new Error("Failed to save order");
        }
        toast.success("Row order saved");
        // No refetch - state already updated optimistically; Ably will merge if needed
      })
      .catch((error) => {
        logger.error("Failed to save order:", error);
        toast.error("Failed to save row order");
        // Revert the optimistic update on error
        setReelOrder(previousOrder);
        setAllReels(previousReels);
      });
  };

  const getDisplayValue = (
    rowId: string,
    field: string,
    originalValue: string | undefined
  ) => {
    const key = `${rowId}_${field}`;
    const editedValue = editedData[key];
    if (editedValue !== undefined) return editedValue;
    return originalValue ?? "";
  };

  // Cleanup empty rows when drawer closes
  useEffect(() => {
    if (!open && allReels.length > 0) {
      const emptyRows = allReels.filter(
        (reel) => !reel.topics || reel.topics.trim() === ""
      );
      if (emptyRows.length > 0) {
        const emptyRowIds = emptyRows.map((r) => r.id);
        fetch(`/api/reels`, {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reelIds: emptyRowIds }),
        }).catch((error) => {
          logger.error("Failed to delete empty reels:", error);
        });
      }
    }
  }, [open, allReels]);

  const reelsTable = useMemo(
    () =>
      reels.map((reel) => ({
        ...reel,
        status: formatStatusLabel(reel.videoStatus),
      })),
    [reels]
  );

  // SortableReelRow Component
  interface SortableReelRowProps {
    reelId: string;
    isEditMode: boolean;
    className?: string;
    children: React.ReactNode;
  }

  function SortableReelRow({
    reelId,
    isEditMode,
    className,
    children,
  }: SortableReelRowProps) {
    const {
      setNodeRef,
      transform,
      transition,
      isDragging,
      attributes,
      listeners,
    } = useSortable({
      id: reelId,
      disabled: !isEditMode,
    });

    const style = {
      transform: CSS.Transform.toString(transform),
      transition: isDragging ? undefined : transition,
      opacity: isDragging ? 0.3 : 1,
      cursor: isDragging ? "grabbing" : "default",
    };

    const childrenArray = React.Children.toArray(children);

    // Add drag handle as first cell when in edit mode
    const processedChildren = isEditMode
      ? [
          <TableCell key={`drag-${reelId}`} className="w-10">
            <div
              {...attributes}
              {...listeners}
              className="cursor-grab active:cursor-grabbing p-1.5 hover:bg-gray-100 rounded inline-flex items-center justify-center touch-none"
              style={{ touchAction: "none", userSelect: "none" }}
            >
              <GripVertical className="h-4 w-4 text-gray-400" />
            </div>
          </TableCell>,
          ...childrenArray,
        ]
      : childrenArray;

    return (
      <TableRow
        ref={setNodeRef}
        style={style}
        className={`${className} ${
          isDragging ? "ring-2 ring-primary ring-offset-1" : ""
        }`}
      >
        {processedChildren}
      </TableRow>
    );
  }

  const renderContent = () => {
    if (loading) {
      return (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      );
    }

    if (error) {
      return (
        <div className="rounded-md border border-destructive/40 bg-destructive/5 p-4 text-sm text-destructive">
          {error}
        </div>
      );
    }

    if (!shoot) {
      return (
        <div className="text-sm text-muted-foreground">
          No shoot details available.
        </div>
      );
    }

    return (
      <div className="space-y-8 pr-4">
        <div className="space-y-3">
          <div className="flex items-center justify-between">
          <div className="text-sm font-semibold">Reels</div>
            <div className="flex items-center gap-3">
              {isAutoSaving && (
                <span className="text-sm text-muted-foreground flex items-center gap-2">
                  <div className="h-4 w-4 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                  Auto-saving...
                </span>
              )}
              <div className="flex items-center gap-2">
                <Input
                  value={topicInput}
                  onChange={(e) => setTopicInput(e.target.value)}
                  placeholder="Enter topic name"
                  className="h-9 w-48"
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      handleAddRow();
                    }
                  }}
                />
                <Button
                  onClick={handleAddRow}
                  className="bg-primary hover:bg-primary/90"
                  disabled={loading || isAutoSaving}
                >
                  <Plus className="h-4 w-4 mr-2" />
                  Add Reel
                </Button>
                <Button
                  onClick={() => setIsEditMode(!isEditMode)}
                  variant={isEditMode ? "default" : "outline"}
                  disabled={loading || isAutoSaving}
                >
                  <Edit className="h-4 w-4 mr-2" />
                  {isEditMode ? "Done" : "Edit"}
                </Button>
              </div>
            </div>
          </div>
          <div className="rounded-lg border">
            {displayReels.length > 0 ? (
              <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragStart={handleDragStart}
                onDragEnd={handleDragEnd}
              >
              <Table>
                <TableHeader>
                  <TableRow>
                      {isEditMode && (
                        <TableHead className="text-center w-10"></TableHead>
                      )}
                      <TableHead className="text-center w-24">
                        Shoot ID
                      </TableHead>
                      <TableHead className="text-center">Topics</TableHead>
                      <TableHead className="text-center">
                        Video Editor
                      </TableHead>
                      <TableHead className="text-center">
                        Video Status
                      </TableHead>
                      <TableHead className="text-center">
                        Completed Date
                      </TableHead>
                      <TableHead className="text-center">QC</TableHead>
                      <TableHead className="text-center">
                        Delivered Date
                      </TableHead>
                      <TableHead className="text-center">Posted By</TableHead>
                      <TableHead className="text-center">Posted Date</TableHead>
                      <TableHead className="text-center">Video</TableHead>
                      <TableHead className="text-center">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                  <SortableContext
                    items={displayReels.map((r) => r.id)}
                    strategy={verticalListSortingStrategy}
                  >
                <TableBody>
                      {displayReels.map((reel) => {
                        const topicsValue = getDisplayValue(
                          reel.id,
                          "topics",
                          reel.topics
                        );
                        const videoEditorValue = getDisplayValue(
                          reel.id,
                          "videoEditor",
                          reel.videoEditor
                        );
                        const rawVideoStatus = getDisplayValue(
                          reel.id,
                          "videoStatus",
                          typeof reel.videoStatus === "string"
                            ? reel.videoStatus
                            : undefined
                        );
                        const videoStatusValue =
                          typeof rawVideoStatus === "string"
                            ? normalizeVideoStatusValue(rawVideoStatus) ??
                              (rawVideoStatus as VideoStatus)
                            : undefined;
                        const qcValue = getDisplayValue(reel.id, "qc", reel.qc);
                        const postedByValue = getDisplayValue(
                          reel.id,
                          "postedBy",
                          reel.postedBy
                        );
                        const linkValue = getDisplayValue(
                          reel.id,
                          "link",
                          reel.link
                        );
                        const completedDateValue = getDisplayValue(
                          reel.id,
                          "completedDate",
                          reel.completedDate
                        );
                        const deliveredDateValue = getDisplayValue(
                          reel.id,
                          "deliveredDate",
                          reel.deliveredDate
                        );
                        const postedDateValue = getDisplayValue(
                          reel.id,
                          "postedDate",
                          reel.postedDate
                        );

                        return (
                          <SortableReelRow
                            key={reel.id}
                            reelId={reel.id}
                            isEditMode={isEditMode}
                          >
                            <TableCell className="font-mono text-sm w-24">
                              {shoot.id.slice(-8)}
                      </TableCell>
                            <TableCell className="w-48">
                              {editingTopicId === reel.id ? (
                                <Input
                                  value={editingTopicValue}
                                  onChange={(e) =>
                                    setEditingTopicValue(e.target.value)
                                  }
                                  onBlur={() => {
                                    handleValueChange(
                                      reel.id,
                                      "topics",
                                      editingTopicValue
                                    );
                                    setEditingTopicId(null);
                                    setEditingTopicValue("");
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") {
                                      handleValueChange(
                                        reel.id,
                                        "topics",
                                        editingTopicValue
                                      );
                                      setEditingTopicId(null);
                                      setEditingTopicValue("");
                                    } else if (e.key === "Escape") {
                                      setEditingTopicId(null);
                                      setEditingTopicValue("");
                                    }
                                  }}
                                  className="h-8 text-sm"
                                  autoFocus
                                />
                              ) : (
                                <div
                                  onDoubleClick={() => {
                                    setEditingTopicId(reel.id);
                                    setEditingTopicValue(topicsValue);
                                  }}
                                  className="cursor-pointer hover:bg-gray-50 p-1 rounded min-h-[2rem] flex items-center"
                                >
                                  {topicsValue || "Double-click to edit"}
                                </div>
                              )}
                              <ClientApprovalBadge
                                status={reel.clientApprovalStatus}
                                note={reel.clientApprovalNote}
                              />
                              <ClientApprovalNote
                                status={reel.clientApprovalStatus}
                                note={reel.clientApprovalNote}
                              />
                      </TableCell>
                            <TableCell className="w-40">
                              <Select
                                value={videoEditorValue || ""}
                                onValueChange={(value) =>
                                  handleValueChange(
                                    reel.id,
                                    "videoEditor",
                                    value
                                  )
                                }
                              >
                                <SelectTrigger className="h-8 text-sm">
                                  <SelectValue placeholder="Select editor" />
                                </SelectTrigger>
                                <SelectContent>
                                  {videoEditorsList
                                    .filter((member) => member.name)
                                    .map((member) => (
                                      <SelectItem
                                        key={member.id}
                                        value={member.name}
                                      >
                                        {member.name}
                                      </SelectItem>
                                    ))}
                                  <SelectItem value="Freelancer">
                                    Freelancer
                                  </SelectItem>
                                </SelectContent>
                              </Select>
                      </TableCell>
                            <TableCell className="w-40">
                              <Select
                                value={videoStatusValue || ""}
                                onValueChange={(value) =>
                                  handleValueChange(
                                    reel.id,
                                    "videoStatus",
                                    value
                                  )
                                }
                              >
                                <SelectTrigger className="h-8 text-sm">
                                  <SelectValue placeholder="Select status" />
                                </SelectTrigger>
                                <SelectContent>
                                  {VIDEO_STATUS_OPTIONS.map((option) => (
                                    <SelectItem
                                      key={option.value}
                                      value={option.value}
                                    >
                                      {option.label}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                      </TableCell>
                            <TableCell className="w-40">
                              <Popover>
                                <PopoverTrigger asChild>
                                  <Button
                                    variant="outline"
                                    className="h-8 text-sm w-full justify-start"
                                  >
                                    <CalendarIcon className="mr-2 h-4 w-4" />
                                    {completedDateValue
                                      ? format(
                                          new Date(completedDateValue),
                                          "MMM dd, yyyy"
                                        )
                                      : "Select date"}
                                  </Button>
                                </PopoverTrigger>
                                <PopoverContent
                                  className="w-auto p-0"
                                  align="start"
                                >
                                  <CalendarComponent
                                    mode="single"
                                    selected={
                                      completedDateValue
                                        ? new Date(completedDateValue)
                                        : undefined
                                    }
                                    onSelect={(date) =>
                                      handleDateChange(
                                        reel.id,
                                        "completedDate",
                                        date
                                      )
                                    }
                                  />
                                </PopoverContent>
                              </Popover>
                      </TableCell>
                            <TableCell className="w-40">
                              <Select
                                value={qcValue || ""}
                                onValueChange={(value) =>
                                  handleValueChange(reel.id, "qc", value)
                                }
                              >
                                <SelectTrigger className="h-8 text-sm">
                                  <SelectValue placeholder="Select QC" />
                                </SelectTrigger>
                                <SelectContent>
                                  {teamMembers.map((member) => (
                                    <SelectItem
                                      key={member.id}
                                      value={member.name}
                                    >
                                      {member.name}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                      </TableCell>
                            <TableCell className="w-40">
                              <Popover>
                                <PopoverTrigger asChild>
                                  <Button
                                    variant="outline"
                                    className="h-8 text-sm w-full justify-start"
                                  >
                                    <CalendarIcon className="mr-2 h-4 w-4" />
                                    {deliveredDateValue
                                      ? format(
                                          new Date(deliveredDateValue),
                                          "MMM dd, yyyy"
                                        )
                                      : "Select date"}
                                  </Button>
                                </PopoverTrigger>
                                <PopoverContent
                                  className="w-auto p-0"
                                  align="start"
                                >
                                  <CalendarComponent
                                    mode="single"
                                    selected={
                                      deliveredDateValue
                                        ? new Date(deliveredDateValue)
                                        : undefined
                                    }
                                    onSelect={(date) =>
                                      handleDateChange(
                                        reel.id,
                                        "deliveredDate",
                                        date
                                      )
                                    }
                                  />
                                </PopoverContent>
                              </Popover>
                      </TableCell>
                            <TableCell className="w-40">
                              <Select
                                value={postedByValue || ""}
                                onValueChange={(value) =>
                                  handleValueChange(reel.id, "postedBy", value)
                                }
                              >
                                <SelectTrigger className="h-8 text-sm">
                                  <SelectValue placeholder="Select manager" />
                                </SelectTrigger>
                                <SelectContent>
                                  {(() => {
                                    // A manager with no name can't be a valid
                                    // Select.Item value (Radix rejects "");
                                    // postedBy is stored as a name, so such an
                                    // account can't be selected anyway.
                                    const named = (socialMediaManagers || []).filter(
                                      (manager) => manager.name,
                                    );
                                    return named.length > 0 ? (
                                      named.map((manager) => (
                                        <SelectItem key={manager.id} value={manager.name}>
                                          {manager.name}
                                        </SelectItem>
                                      ))
                                    ) : (
                                      <SelectItem value="__no_managers" disabled>
                                        No managers available
                                      </SelectItem>
                                    );
                                  })()}
                                </SelectContent>
                              </Select>
                      </TableCell>
                            <TableCell className="w-40">
                              <Popover>
                                <PopoverTrigger asChild>
                                  <Button
                                    variant="outline"
                                    className="h-8 text-sm w-full justify-start"
                                  >
                                    <CalendarIcon className="mr-2 h-4 w-4" />
                                    {postedDateValue
                                      ? format(
                                          new Date(postedDateValue),
                                          "MMM dd, yyyy"
                                        )
                                      : "Select date"}
                                  </Button>
                                </PopoverTrigger>
                                <PopoverContent
                                  className="w-auto p-0"
                                  align="start"
                                >
                                  <CalendarComponent
                                    mode="single"
                                    selected={
                                      postedDateValue
                                        ? new Date(postedDateValue)
                                        : undefined
                                    }
                                    onSelect={(date) =>
                                      handleDateChange(
                                        reel.id,
                                        "postedDate",
                                        date
                                      )
                                    }
                                  />
                                </PopoverContent>
                              </Popover>
                            </TableCell>
                            <TableCell className="w-48">
                              <input
                                type="file"
                                accept="video/*"
                                className="hidden"
                                ref={(el) => {
                                  videoInputRefs.current[reel.id] = el;
                                }}
                                onChange={(e) => {
                                  const file = e.target.files?.[0];
                                  e.target.value = "";
                                  if (file) handleUploadVideo(reel.id, file);
                                }}
                              />
                              {uploadingReelId === reel.id ? (
                                <div className="flex items-center gap-2 text-sm text-muted-foreground h-8">
                                  <Loader2 className="h-4 w-4 animate-spin" />
                                  Uploading...
                                </div>
                              ) : reel.videoAssetId ? (
                                <div className="flex items-center gap-1">
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => handlePlayVideo(reel.videoAssetId!)}
                                    title={reel.videoAsset?.name || "Play video"}
                                    className="h-8 flex-1 justify-start gap-1.5 text-sm font-normal truncate"
                                  >
                                    <Play className="h-3.5 w-3.5 flex-shrink-0 text-primary" />
                                    <span className="truncate">
                                      {reel.videoAsset?.name || "Video"}
                                    </span>
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    title="Replace video"
                                    className="h-8 w-8 p-0 flex-shrink-0"
                                    onClick={() => videoInputRefs.current[reel.id]?.click()}
                                  >
                                    <Upload className="h-3.5 w-3.5" />
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    title="Remove video"
                                    className="h-8 w-8 p-0 flex-shrink-0 text-red-600 hover:text-red-700 hover:bg-red-50"
                                    onClick={() => handleRemoveVideo(reel.id)}
                                  >
                                    <X className="h-3.5 w-3.5" />
                                  </Button>
                                </div>
                              ) : (
                                <div className="space-y-1">
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    className="h-8 gap-1.5 text-sm"
                                    onClick={() => videoInputRefs.current[reel.id]?.click()}
                                  >
                                    <Upload className="h-3.5 w-3.5" />
                                    Upload
                                  </Button>
                                  {linkValue && (
                                    <a
                                      href={linkValue}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="block text-xs text-muted-foreground truncate hover:underline"
                                      title={linkValue}
                                    >
                                      Legacy link
                                    </a>
                                  )}
                                </div>
                              )}
                            </TableCell>
                            <TableCell className="w-40">
                              <Button
                                onClick={() => handleDeleteRow(reel.id)}
                                variant="ghost"
                                size="sm"
                                className="h-8 w-8 p-0 text-red-600 hover:text-red-700 hover:bg-red-50"
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </TableCell>
                          </SortableReelRow>
                        );
                      })}
                    </TableBody>
                  </SortableContext>
                </Table>
                <DragOverlay
                  adjustScale={false}
                  style={{
                    cursor: "grabbing",
                  }}
                >
                  {activeReelId
                    ? (() => {
                        const activeReel = displayReels.find(
                          (r) => r.id === activeReelId
                        );
                        if (!activeReel) return null;

                        const topicsValue = getDisplayValue(
                          activeReel.id,
                          "topics",
                          activeReel.topics
                        );
                        const videoEditorValue = getDisplayValue(
                          activeReel.id,
                          "videoEditor",
                          activeReel.videoEditor
                        );
                        const rawVideoStatus = getDisplayValue(
                          activeReel.id,
                          "videoStatus",
                          typeof activeReel.videoStatus === "string"
                            ? activeReel.videoStatus
                            : undefined
                        );
                        const videoStatusValue =
                          typeof rawVideoStatus === "string"
                            ? normalizeVideoStatusValue(rawVideoStatus) ??
                              (rawVideoStatus as VideoStatus)
                            : undefined;
                        const qcValue = getDisplayValue(
                          activeReel.id,
                          "qc",
                          activeReel.qc
                        );
                        const postedByValue = getDisplayValue(
                          activeReel.id,
                          "postedBy",
                          activeReel.postedBy
                        );
                        const completedDateValue = getDisplayValue(
                          activeReel.id,
                          "completedDate",
                          activeReel.completedDate
                        );
                        const deliveredDateValue = getDisplayValue(
                          activeReel.id,
                          "deliveredDate",
                          activeReel.deliveredDate
                        );
                        const postedDateValue = getDisplayValue(
                          activeReel.id,
                          "postedDate",
                          activeReel.postedDate
                        );

                        return (
                          <div
                            className="bg-white shadow-2xl border-2 border-primary rounded-lg overflow-hidden"
                            style={{
                              opacity: 0.95,
                              width: "100%",
                              maxWidth: "100%",
                              pointerEvents: "none",
                              cursor: "grabbing",
                              transform: "translateY(-190px)",
                            }}
                          >
                            <Table
                              className="w-full"
                              style={{ tableLayout: "fixed" }}
                            >
                              <TableBody>
                                <TableRow className="bg-white">
                                  {isEditMode && (
                                    <TableCell className="w-10">
                                      <div className="p-1.5">
                                        <GripVertical className="h-4 w-4 text-gray-400" />
                                      </div>
                                    </TableCell>
                                  )}
                                  <TableCell className="font-mono text-sm w-24">
                                    {shoot.id.slice(-8)}
                                  </TableCell>
                                  <TableCell className="w-48">
                                    <div className="p-1 rounded min-h-[2rem] flex items-center">
                                      {topicsValue || "—"}
                                    </div>
                                  </TableCell>
                                  <TableCell className="w-40">
                                    {videoEditorValue || "—"}
                                  </TableCell>
                                  <TableCell className="w-40">
                                    {videoStatusValue ? (
                                      <Badge variant="secondary">
                                        {formatStatusLabel(videoStatusValue)}
                                      </Badge>
                        ) : (
                          "—"
                        )}
                      </TableCell>
                                  <TableCell className="w-40">
                                    {completedDateValue
                                      ? format(
                                          new Date(completedDateValue),
                                          "MMM dd, yyyy"
                                        )
                                      : "—"}
                                  </TableCell>
                                  <TableCell className="w-40">
                                    {qcValue || "—"}
                                  </TableCell>
                                  <TableCell className="w-40">
                                    {deliveredDateValue
                                      ? format(
                                          new Date(deliveredDateValue),
                                          "MMM dd, yyyy"
                                        )
                                      : "—"}
                                  </TableCell>
                                  <TableCell className="w-40">
                                    {postedByValue || "—"}
                                  </TableCell>
                                  <TableCell className="w-40">
                                    {postedDateValue
                                      ? format(
                                          new Date(postedDateValue),
                                          "MMM dd, yyyy"
                                        )
                                      : "—"}
                                  </TableCell>
                                  <TableCell className="w-48">
                                    <div className="text-sm truncate max-w-[200px] flex items-center gap-1.5">
                                      {activeReel.videoAssetId ? (
                                        <>
                                          <VideoIcon className="h-3.5 w-3.5 flex-shrink-0 text-primary" />
                                          {activeReel.videoAsset?.name || "Video"}
                                        </>
                                      ) : (
                                        "—"
                                      )}
                                    </div>
                                  </TableCell>
                                  <TableCell className="w-40">
                                    <Trash2 className="h-4 w-4 text-gray-400" />
                                  </TableCell>
                    </TableRow>
                </TableBody>
              </Table>
                          </div>
                        );
                      })()
                    : null}
                </DragOverlay>
              </DndContext>
            ) : (
              <div className="p-6 text-center text-muted-foreground">
                No reels recorded yet.
              </div>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.6fr)]">
          <div className="rounded-lg border bg-muted/30 p-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {summaryDetails.map(({ label, value, icon: Icon, badge }) => (
                <div key={label} className="space-y-1">
                  <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    {Icon ? <Icon className="h-3.5 w-3.5" /> : null}
                    {label}
                  </div>
                  <div className="text-base font-semibold">
                    {badge ? (
                      <Badge className={getStatusBadgeClass(value)}>
                        {value}
                      </Badge>
                    ) : (
                      value
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-lg border bg-background">
            <div className="flex items-center gap-2 px-4 py-3 border-b">
              <Layers className="h-4 w-4 text-primary" />
              <span className="text-sm font-semibold">Pipeline</span>
            </div>
            <div className="divide-y">
              {pipelineStages.map((entry) => {
                const statusLabel = formatStatusLabel(entry.status);
                const isCurrent = entry.key === currentStageKey;
                return (
                  <div
                    key={entry.key}
                    className={`flex items-center gap-3 px-4 py-3 ${
                      isCurrent ? "bg-primary/5" : ""
                    }`}
                  >
                    <entry.icon className="h-5 w-5 flex-shrink-0" />
                    <div className="flex-1">
                      <p className="font-semibold text-sm">{entry.label}</p>
                      <div className="text-xs text-muted-foreground space-y-0.5">
                        <p>
                          {entry.dueDate
                            ? `Due ${formatDateValue(entry.dueDate)}`
                            : "No due date"}
                        </p>
                        {entry.completedAt && (
                          <p>Completed {formatDateValue(entry.completedAt)}</p>
                        )}
                      </div>
                    </div>
                    <Badge
                      className={getStatusBadgeClass(statusLabel)}
                      variant="secondary"
                    >
                      {statusLabel}
                    </Badge>
                  </div>
                );
              })}
            </div>
          </div>

          {shootTopicsList.length > 0 && (
            <div className="rounded-lg border bg-background">
              <div className="flex items-center gap-2 px-4 py-3 border-b">
                <span className="text-sm font-semibold">Shoot topics</span>
              </div>
              <div className="px-4 py-2 flex flex-wrap gap-2">
                {shootTopicsList.map((t) => (
                  <span key={t.id} className="inline-flex items-center gap-1">
                    <Badge variant="secondary">{t.name}</Badge>
                    <ClientApprovalBadge
                      status={t.clientApprovalStatus}
                      note={t.clientApprovalNote}
                    />
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent className="max-h-[85vh] flex flex-col">
        <DrawerHeader className="pb-4 px-6 pt-6 flex-shrink-0">
              <DrawerTitle>{shoot?.title || "Shoot details"}</DrawerTitle>
              <DrawerDescription>
                {shoot
                  ? `${formatDateValue(shoot.date)} • ${getTimeLabel(shoot)} • ${
                      shoot.client?.name || "Unnamed client"
                    }`
                  : "View shoot information and associated reels"}
              </DrawerDescription>
            </DrawerHeader>
        <div 
          ref={scrollContainerRef}
          className="px-6 pb-6 overflow-y-auto flex-1 min-h-0"
        >
            {renderContent()}
          </div>
      </DrawerContent>

      <AlertDialog open={deleteConfirmOpen} onOpenChange={setDeleteConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Reel</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete this reel? This action cannot be
              undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDeleteRow}
              className="bg-red-600 hover:bg-red-700"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Drawer>
  );
}
