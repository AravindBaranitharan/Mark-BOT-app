"use client";

import React, {
  useState,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useCallback,
} from "react";
import { useRouter } from "next/navigation";
import { logger } from "@/lib/logger";
import {
  ReelEditorSelect,
  useReelEditorOptions,
  type ReelEditorChange,
} from "@/components/teams/reel-editor-select";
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
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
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
import { Calendar } from "@/components/ui/calendar";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import {
  Save,
  Plus,
  Camera,
  CalendarIcon,
  GripVertical,
  MapPin,
  Clock,
  Edit,
  Trash2,
  X,
  Check,
  Upload,
  Play,
  Loader2,
  Video as VideoIcon,
} from "lucide-react";
import { format } from "date-fns";
import { SOCIAL_MEDIA_TEAM_ID } from "@/lib/constants/social-media";
import {
  ClientApprovalBadge,
  ClientApprovalNote,
  confirmPostingReel,
  type ClientApprovalStatus,
} from "@/components/teams/client-approval-badge";

export interface TeamMember {
  id: string;
  name: string;
  email: string;
  position?: string;
  isActive?: boolean;
}


type VideoStatus =
  | "not_started"
  | "in_editing"
  | "stashed"
  | "in_qc"
  | "completed"
  | "posted";

interface Reel {
  id: string;
  shootDate?: string;
  topics: string;
  writersName?: string;
  videoEditor?: string | null;
  videoEditorId?: string | null;
  videoEditorUser?: { id: string; name: string | null } | null;
  videoStatus?: VideoStatus | string | null;
  completedDate?: string;
  qc?: string;
  deliveredDate?: string;
  postedBy?: string;
  postedDate?: string;
  link?: string;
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

interface Shoot {
  id: string;
  date: string;
  title: string;
  location?: string;
  status: string;
  duration?: string;
  timeSlot?: string;
  shootType?: "indoor" | "outdoor";
  client?: {
    id: string;
    name: string;
  };
  team?: {
    id: string;
    name: string;
    color: string;
  };
  reels?: Reel[];
}

interface PastShootsDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  shoot: Shoot | null;
  teamId: string;
  onInventoryUpdated?: () => Promise<void> | void;
  socialMediaManagersOverride?: TeamMember[];
  canPerformActions?: boolean; // Whether user can perform actions (add row, add topic, etc.)
}

type ActivityLogPayload = {
  action: "created" | "updated" | "deleted" | string;
  entityType: string;
  entityId?: string;
  description: string;
  metadata?: Record<string, unknown>;
  oldValues?: Record<string, unknown>;
  newValues?: Record<string, unknown>;
};

const REEL_FIELD_CONFIG: Record<string, { label: string; isDate?: boolean }> = {
  topics: { label: "Topic" },
  writersName: { label: "Writer" },
  videoEditor: { label: "Video Editor" },
  videoStatus: { label: "Video Status" },
  completedDate: { label: "Completed Date", isDate: true },
  qc: { label: "QC" },
  deliveredDate: { label: "Delivered Date", isDate: true },
  postedBy: { label: "Posted By" },
  postedDate: { label: "Posted Date", isDate: true },
  link: { label: "Link" },
  shootDate: { label: "Shoot Date", isDate: true },
};

const VIDEO_STATUS_OPTIONS: Array<{ value: VideoStatus; label: string }> = [
  { value: "not_started", label: "Not Started" },
  { value: "in_editing", label: "In Editing" },
  { value: "stashed", label: "Stashed" },
  { value: "in_qc", label: "In QC" },
  { value: "completed", label: "Completed" },
  { value: "posted", label: "Posted" },
];

const legacyStatusMap: Record<string, VideoStatus> = {
  started: "in_editing",
  "work pending": "not_started",
  "video edited": "stashed",
};

const normalizeVideoStatusValue = (
  status?: string | null
): VideoStatus | undefined => {
  if (!status) return undefined;
  const lower = status.toLowerCase();
  const direct = VIDEO_STATUS_OPTIONS.find((option) => option.value === lower);
  if (direct) {
    return direct.value;
  }
  return legacyStatusMap[lower];
};

const getVideoStatusLabel = (value?: string | null) => {
  if (!value) return "Not set";
  const normalized = normalizeVideoStatusValue(value);
  if (normalized) {
    const option = VIDEO_STATUS_OPTIONS.find(
      (option) => option.value === normalized
    );
    if (option) return option.label;
  }
  return value;
};

const normalizeLogValue = (field: string, value: unknown): string => {
  if (value === null || value === undefined) {
    return "";
  }

  const config = REEL_FIELD_CONFIG[field];
  if (config?.isDate) {
    const parsed = new Date(value as string | number | Date);
    if (!Number.isNaN(parsed.getTime())) {
      return format(parsed, "yyyy-MM-dd");
    }
  }

  if (field === "videoStatus") {
    if (typeof value === "string") {
      const normalized = normalizeVideoStatusValue(value);
      return normalized ?? value.toLowerCase();
    }
    return "";
  }

  if (typeof value === "string") {
    return value.trim();
  }

  if (value instanceof Date) {
    return format(value, "yyyy-MM-dd");
  }

  return String(value);
};

const formatLogDisplayValue = (field: string, value: unknown): string => {
  if (value === null || value === undefined || value === "") {
    return "Not set";
  }

  if (field === "videoStatus") {
    return getVideoStatusLabel(
      typeof value === "string" ? value : String(value)
    );
  }

  const config = REEL_FIELD_CONFIG[field];
  if (config?.isDate) {
    const parsed = new Date(value as string | number | Date);
    if (!Number.isNaN(parsed.getTime())) {
      return format(parsed, "MMM dd, yyyy");
    }
  }

  if (value instanceof Date) {
    return format(value, "MMM dd, yyyy");
  }

  return String(value);
};

const buildFieldChangeSentence = (
  field: string,
  oldValue: unknown,
  newValue: unknown
): string | null => {
  const config = REEL_FIELD_CONFIG[field];
  const label = config?.label || field;
  const formattedOld = formatLogDisplayValue(field, oldValue);
  const formattedNew = formatLogDisplayValue(field, newValue);

  const normalizedNew =
    newValue === undefined || newValue === null
      ? ""
      : typeof newValue === "string"
      ? newValue.trim()
      : newValue;

  if (normalizedNew === "" || normalizedNew === null) {
    if (formattedOld === "Not set") {
      return null;
    }
    return `Cleared ${label} (was ${formattedOld}).`;
  }

  if (formattedOld === "Not set") {
    return `Set ${label} to ${formattedNew}.`;
  }

  if (formattedOld === formattedNew) {
    return null;
  }

  return `Updated ${label} from ${formattedOld} to ${formattedNew}.`;
};

const buildCreateLogEntries = (
  reels: Reel[],
  shoot: Shoot,
  teamId: string
): ActivityLogPayload[] => {
  return reels.map((reel) => {
    const detailEntries: string[] = [];
    const newValues: Record<string, unknown> = {};

    Object.entries(reel).forEach(([field, value]) => {
      if (field === "id") return;
      if (field === "shootDate" && (!value || String(value).trim() === "")) {
        return;
      }
      if (value === undefined || value === null) return;
      if (typeof value === "string" && value.trim() === "") return;

      const config = REEL_FIELD_CONFIG[field];
      const label = config?.label || field;
      detailEntries.push(`${label}: ${formatLogDisplayValue(field, value)}`);
      newValues[field] = value;
    });

    const topic = reel.topics?.trim();
    let description = `Created new reel for shoot "${shoot.title}"${
      topic ? ` (Topic: ${topic})` : ""
    }.`;

    if (detailEntries.length > 0) {
      description += ` Details: ${detailEntries.join("; ")}.`;
    }

    return {
      action: "created",
      entityType: "reel",
      description,
      metadata: {
        shootId: shoot.id,
        shootTitle: shoot.title,
        topic: topic || undefined,
        tempReelId: reel.id,
        fieldsCaptured: Object.keys(newValues),
        teamId,
      },
      newValues,
    };
  });
};

const buildUpdateLogEntries = (
  editedData: Record<string, string>,
  allReels: Reel[],
  shoot: Shoot,
  teamId: string
): ActivityLogPayload[] => {
  const entriesByReel = new Map<
    string,
    {
      reel: Reel;
      changes: string[];
      oldValues: Record<string, unknown>;
      newValues: Record<string, unknown>;
    }
  >();

  for (const [compoundKey, newValue] of Object.entries(editedData)) {
    const [reelId, field] = compoundKey.split("_");
    if (!reelId || !field) continue;
    if (!REEL_FIELD_CONFIG[field]) continue;

    const reel = allReels.find((item) => item.id === reelId);
    if (!reel) continue;

    const typedField = field as keyof Reel;
    const originalValue = reel[typedField];
    const normalizedOld = normalizeLogValue(field, originalValue);
    const normalizedNew = normalizeLogValue(field, newValue);

    if (normalizedOld === normalizedNew) {
      continue;
    }

    let entry = entriesByReel.get(reelId);
    if (!entry) {
      entry = {
        reel,
        changes: [],
        oldValues: {},
        newValues: {},
      };
      entriesByReel.set(reelId, entry);
    }

    entry.oldValues[field] =
      originalValue === undefined || originalValue === ""
        ? null
        : originalValue;
    entry.newValues[field] = newValue === "" ? null : newValue;

    const sentence = buildFieldChangeSentence(field, originalValue, newValue);
    if (sentence) {
      entry.changes.push(sentence);
    }
  }

  return Array.from(entriesByReel.values())
    .filter((entry) => entry.changes.length > 0)
    .map((entry) => {
      const topic = entry.reel.topics?.trim();
      const description = `Updated reel for shoot "${shoot.title}"${
        topic ? ` (Topic: ${topic})` : ""
      }. ${entry.changes.join(" ")}`.trim();

      return {
        action: "updated",
        entityType: "reel",
        entityId: entry.reel.id,
        description,
        metadata: {
          shootId: shoot.id,
          shootTitle: shoot.title,
          reelId: entry.reel.id,
          topic: topic || undefined,
          fieldsChanged: Object.keys(entry.newValues),
          teamId,
        },
        oldValues: entry.oldValues,
        newValues: entry.newValues,
      } as ActivityLogPayload;
    });
};

// Sortable Reel Row Component - handles drag and drop for reel rows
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
    transition: isDragging ? undefined : transition, // Disable transition during drag for smoother feel
    opacity: isDragging ? 0.4 : 1,
    cursor: isDragging ? "grabbing" : "default",
  };

  // Process children to inject drag handle with listeners when in edit mode
  const childrenArray = React.Children.toArray(children);
  const processedChildren = childrenArray.map((child, index) => {
    // The first child should be the drag handle placeholder when in edit mode
    if (
      isEditMode &&
      index === 0 &&
      React.isValidElement(child) &&
      child.type === TableCell
    ) {
      const props = child.props as { className?: string };
      if (props.className?.includes("w-10")) {
        // Replace with drag handle that has listeners
        return (
          <TableCell key={`drag-${reelId}`} className="w-10">
            <div
              {...attributes}
              {...listeners}
              className="cursor-grab active:cursor-grabbing p-1.5 hover:bg-gray-100 rounded inline-flex items-center justify-center touch-none"
              style={{ touchAction: "none", userSelect: "none" }}
            >
              <GripVertical className="h-4 w-4 text-gray-400" />
            </div>
          </TableCell>
        );
      }
    }
    return child;
  });

  return (
    <TableRow ref={setNodeRef} style={style} className={className}>
      {processedChildren}
    </TableRow>
  );
}

// Drag Handle Component - uses listeners from parent context
// This component should be used inside SortableTableRow
function DragHandleCell({
  attributes,
  listeners,
}: {
  attributes: any;
  listeners: any;
}) {
  return (
    <TableCell className="w-10">
      <div
        {...attributes}
        {...listeners}
        className="cursor-grab active:cursor-grabbing p-1 hover:bg-gray-100 rounded inline-block"
      >
        <GripVertical className="h-4 w-4 text-gray-400" />
      </div>
    </TableCell>
  );
}

export function PastShootsDrawer({
  open,
  onOpenChange,
  shoot,
  teamId,
  onInventoryUpdated,
  socialMediaManagersOverride,
  canPerformActions = true,
}: PastShootsDrawerProps) {
  const router = useRouter();
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [editedData, setEditedData] = useState<Record<string, string>>({});
  const [isLoading, setIsLoading] = useState(false);
  const [allReels, setAllReels] = useState<Reel[]>([]);
  const [socialMediaManagers, setSocialMediaManagers] = useState<TeamMember[]>(
    socialMediaManagersOverride ?? []
  );
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([]);
  const [topicInput, setTopicInput] = useState<string>(""); // Topic input for adding new rows
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [uploadingReelId, setUploadingReelId] = useState<string | null>(null);
  const videoInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const [reelToDelete, setReelToDelete] = useState<string | null>(null);
  const [editingTopicId, setEditingTopicId] = useState<string | null>(null); // Track which topic is being edited
  const [editingTopicValue, setEditingTopicValue] = useState<string>(""); // Temporary value while editing
  const [deletedReelIds, setDeletedReelIds] = useState<string[]>([]);
  const [autoSaveTimeout, setAutoSaveTimeout] = useState<NodeJS.Timeout | null>(
    null
  );
  const [isAutoSaving, setIsAutoSaving] = useState(false);
  const [isEditMode, setIsEditMode] = useState(false);
  const [reelOrder, setReelOrder] = useState<string[]>([]);
  const [activeReelId, setActiveReelId] = useState<string | null>(null);

  // Ref to track scroll container for preserving scroll position during auto-save
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  // Ref to store scroll position that should be restored after updates
  const scrollPositionToRestoreRef = useRef<number | null>(null);

  // Sync social media managers provided from parent (if any)
  useEffect(() => {
    if (Array.isArray(socialMediaManagersOverride)) {
      setSocialMediaManagers(socialMediaManagersOverride);
    }
  }, [socialMediaManagersOverride]);

  // Load team members
  useEffect(() => {
    const loadTeamMembers = async () => {
      try {
        const response = await fetch(`/api/teams/${teamId}/members`);
        if (response.ok) {
          const result = await response.json();
          setTeamMembers(result.data || []);
        }
      } catch (error) {
        logger.error("Failed to load team members:", error);
      }
    };

    if (open && teamId) {
      loadTeamMembers();
    }
  }, [open, teamId]);

  // Staff who can be picked as a reel's editor (the client's team plus video editors)
  const videoEditorOptions = useReelEditorOptions(shoot?.client?.id, open);

  // Load Social Media Managers (when not provided via props)
  useEffect(() => {
    if (Array.isArray(socialMediaManagersOverride)) {
      return;
    }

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
  }, [open, socialMediaManagersOverride]);

  // Get unique topics from existing reels
  const getTopicsFromReels = (): string[] => {
    const uniqueTopics = new Set<string>();
    allReels.forEach((reel) => {
      if (reel.topics && reel.topics.trim() !== "") {
        uniqueTopics.add(reel.topics.trim());
      }
    });
    return Array.from(uniqueTopics).sort();
  };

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
  }, [allReels]); // Restore scroll whenever reels state changes

  // Function to fetch reels with scroll position preservation
  const fetchReels = async (preserveScroll: boolean = false) => {
    if (!shoot) return;

    // Capture scroll position before update if preserving
    if (preserveScroll) {
      const scrollContainer = scrollContainerRef.current;
      scrollPositionToRestoreRef.current = scrollContainer?.scrollTop ?? 0;
    }

    try {
      const response = await fetch(`/api/reels?shootId=${shoot.id}`);
      if (response.ok) {
        const result = await response.json();
        const normalizedReels: Reel[] = (result.data || []).map(
          (reel: Reel) => ({
            ...reel,
            videoStatus:
              normalizeVideoStatusValue(
                typeof reel.videoStatus === "string"
                  ? reel.videoStatus
                  : undefined
              ) ||
              reel.videoStatus ||
              "not_started",
          })
        );

        // Preserve existing order when updating
        setAllReels((prevReels) => {
          // If we have an existing order, preserve it
          setReelOrder((prevOrder) => {
            if (prevOrder.length > 0 && prevReels.length > 0) {
              // Preserve existing order, add any new reels to the end
              const newReelIds = new Set(normalizedReels.map((r) => r.id));
              const orderedIds = prevOrder.filter((id) => newReelIds.has(id));
              const newReels = normalizedReels.filter(
                (r) => !prevOrder.includes(r.id)
              );

              // Sort new reels by creation time
              newReels.sort((a, b) => {
                const aTime = (a as any).createdAt
                  ? new Date((a as any).createdAt).getTime()
                  : 0;
                const bTime = (b as any).createdAt
                  ? new Date((b as any).createdAt).getTime()
                  : 0;
                return aTime - bTime;
              });

              return [...orderedIds, ...newReels.map((r) => r.id)];
            }
            // Initial load - will be set by useEffect
            return prevOrder;
          });

          return normalizedReels;
        });
      }
    } catch (error) {
      logger.error("Failed to load reels:", error);
    }
  };

  // Initialize reelOrder when reels are first loaded
  useEffect(() => {
    if (allReels.length > 0 && reelOrder.length === 0) {
      // Initialize order based on displayOrder if available, otherwise use current order
      const hasDisplayOrder = allReels.some(
        (reel) => (reel as any).displayOrder != null
      );

      if (hasDisplayOrder) {
        // Sort by displayOrder and use that order
        const sorted = [...allReels].sort((a, b) => {
          const aOrder = (a as any).displayOrder ?? Infinity;
          const bOrder = (b as any).displayOrder ?? Infinity;
          if (aOrder !== bOrder) return aOrder - bOrder;
          const aTime = (a as any).createdAt
            ? new Date((a as any).createdAt).getTime()
            : 0;
          const bTime = (b as any).createdAt
            ? new Date((b as any).createdAt).getTime()
            : 0;
          return aTime - bTime;
        });
        setReelOrder(sorted.map((r) => r.id));
      } else {
        // Use current order (creation time sorted)
        const sorted = [...allReels].sort((a, b) => {
          const aTime = (a as any).createdAt
            ? new Date((a as any).createdAt).getTime()
            : 0;
          const bTime = (b as any).createdAt
            ? new Date((b as any).createdAt).getTime()
            : 0;
          return aTime - bTime;
        });
        setReelOrder(sorted.map((r) => r.id));
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allReels.length, reelOrder.length]); // Only run when reels are first loaded

  // Load reels from database when drawer opens
  useEffect(() => {
    if (open && shoot?.id) {
      fetchReels();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, shoot]);

  // Drag and drop sensors - use pointer sensor with activation constraint for smooth dragging
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8, // Match client-shoot-drawer for consistency
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  // Handle drag start - store the active reel data for the overlay
  const handleDragStart = (event: DragStartEvent) => {
    const reelId = event.active.id as string;
    setActiveReelId(reelId);
  };

  // Handle drag end
  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveReelId(null);

    if (!over || active.id === over.id) {
      return;
    }

    // Use reelOrder if it exists and matches allReels, otherwise use displayReels order
    let currentOrderIds: string[];
    if (reelOrder.length > 0 && reelOrder.length === allReels.length) {
      // Use existing reelOrder
      currentOrderIds = [...reelOrder];
    } else {
      // Use displayReels order (sorted by creation time)
      currentOrderIds = displayReels.map((r) => r.id);
    }

    const oldIndex = currentOrderIds.indexOf(active.id as string);
    const newIndex = currentOrderIds.indexOf(over.id as string);

    if (oldIndex !== -1 && newIndex !== -1 && oldIndex !== newIndex) {
      // Store previous state for rollback
      const previousOrder = [...currentOrderIds];
      const previousReels = [...allReels];

      // Create new order by moving the item
      const newOrder = arrayMove(currentOrderIds, oldIndex, newIndex);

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
        displayOrder: index + 1, // Start from 1
      }));

      fetch("/api/reels", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reels: updates,
          teamId: shoot?.team?.id || null,
        }),
      })
        .then((response) => {
          if (!response.ok) {
            throw new Error("Failed to save order");
          }
          toast.success("Row order saved");
        })
        .catch((error) => {
          logger.error("Failed to save order:", error);
          toast.error("Failed to save row order");
          // Revert the optimistic update on error
          setReelOrder(previousOrder);
          setAllReels(previousReels);
        });
    }
  };

  // Cleanup auto-save timeout on unmount
  useEffect(() => {
    return () => {
      if (autoSaveTimeout) {
        clearTimeout(autoSaveTimeout);
      }
    };
  }, [autoSaveTimeout]);

  // Clean up empty rows (rows without topics) when drawer closes
  // Delete empty rows from database if they don't have a topic
  useEffect(() => {
    if (!open) {
      // Find empty rows (rows without topics) in allReels
      const emptyRows = allReels.filter(
        (reel) => !reel.topics || reel.topics.trim() === ""
      );

      // Delete empty rows from database
      if (emptyRows.length > 0) {
        const emptyRowIds = emptyRows.map((reel) => reel.id);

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

  // Display logic: Show all DB reels (sorted by displayOrder, custom order, or creation time)
  // Priority: displayOrder from DB > reelOrder state > creation time
  const displayReels = useMemo(() => {
    // Always use reelOrder if it exists and has matching reels - this preserves order during updates
    if (reelOrder.length > 0) {
      const reelsMap = new Map(allReels.map((reel) => [reel.id, reel]));

      // Create array in the order specified by reelOrder
      const orderedReels = reelOrder
        .map((id) => reelsMap.get(id))
        .filter((reel): reel is typeof reel => reel !== undefined);

      // Add any reels that aren't in the order (newly added reels)
      const orderedIds = new Set(reelOrder);
      const unorderedReels = allReels.filter(
        (reel) => !orderedIds.has(reel.id)
      );

      // Sort unordered reels by creation time and append them
      const sortedUnordered = unorderedReels.sort((a, b) => {
        const aReel = a as any;
        const bReel = b as any;
        const aTime = aReel.createdAt ? new Date(aReel.createdAt).getTime() : 0;
        const bTime = bReel.createdAt ? new Date(bReel.createdAt).getTime() : 0;
        return aTime - bTime;
      });

      return [...orderedReels, ...sortedUnordered];
    }

    // Fallback: Check if reels have displayOrder from database
    const hasDisplayOrder = allReels.some(
      (reel) => (reel as any).displayOrder != null
    );

    if (hasDisplayOrder) {
      // Sort by displayOrder first, then by creation time for items without displayOrder
      return [...allReels].sort((a, b) => {
        const aReel = a as any;
        const bReel = b as any;
        const aOrder = aReel.displayOrder ?? Infinity;
        const bOrder = bReel.displayOrder ?? Infinity;

        if (aOrder !== bOrder) {
          return aOrder - bOrder;
        }

        // If displayOrder is the same (or both null), sort by creation time
        const aTime = aReel.createdAt ? new Date(aReel.createdAt).getTime() : 0;
        const bTime = bReel.createdAt ? new Date(bReel.createdAt).getTime() : 0;
        return aTime - bTime;
      });
    }

    // Otherwise, sort by creation time
    return [...allReels].sort((a, b) => {
      const aReel = a as any;
      const bReel = b as any;
      const aTime = aReel.createdAt ? new Date(aReel.createdAt).getTime() : 0;
      const bTime = bReel.createdAt ? new Date(bReel.createdAt).getTime() : 0;
      return aTime - bTime; // Ascending order - oldest first
    });
  }, [allReels, reelOrder]);

  if (!shoot) return null;

  // Assign (or clear) a reel's video editor: saved right away, the name text is kept in step
  const handleEditorChange = async (rowId: string, change: ReelEditorChange) => {
    const previous = allReels.find((r) => r.id === rowId);
    if (!previous) return;
    const apply = (patch: Partial<Reel>) =>
      setAllReels((prevReels) =>
        prevReels.map((reel) => (reel.id === rowId ? { ...reel, ...patch } : reel))
      );
    apply({
      videoEditorId: change.videoEditorId,
      videoEditor: change.videoEditor,
      videoEditorUser: null,
    });
    try {
      setIsAutoSaving(true);
      const response = await fetch(`/api/reels`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reels: [
            change.videoEditorId
              ? { id: rowId, videoEditorId: change.videoEditorId }
              : change.videoEditor
                ? { id: rowId, videoEditor: change.videoEditor }
                : { id: rowId, videoEditorId: null },
          ],
          teamId: teamId || shoot.team?.id || undefined,
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.success) {
        apply({
          videoEditorId: previous.videoEditorId ?? null,
          videoEditor: previous.videoEditor ?? null,
          videoEditorUser: previous.videoEditorUser ?? null,
        });
        toast.error(result.error || "Failed to update the video editor");
      }
    } catch (error) {
      apply({
        videoEditorId: previous.videoEditorId ?? null,
        videoEditor: previous.videoEditor ?? null,
        videoEditorUser: previous.videoEditorUser ?? null,
      });
      logger.error("Failed to update video editor:", error);
      toast.error("Failed to save. Please try again.");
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

    // Update editedData
    setEditedData((prev) => {
      const updated = {
        ...prev,
        [`${rowId}_${field}`]: value,
      };
      return updated;
    });

    // Save immediately to DB for all fields (in background, no UI impact)
    try {
      setIsAutoSaving(true);

      // Get the current reel to preserve other fields
      const currentReel = allReels.find((r) => r.id === rowId);
      if (!currentReel) {
        logger.error("Reel not found:", rowId);
        return;
      }

      // Build update object with the changed field
      // API expects an array of reels
      // For string fields like link, empty string should be sent as null to clear the field
      let updateValue: string | null | undefined;
      if (value === "") {
        // Empty string means clear the field - send null
        updateValue = null;
      } else if (value) {
        // Non-empty string - send as is
        updateValue = value;
      } else {
        // Undefined or falsy - send undefined (don't update)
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
          teamId: teamId || shoot.team?.id || undefined,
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
          prevReels.map((reel) => (reel.id === rowId ? currentReel : reel))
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
    // Auto-save is already triggered by handleValueChange
  };

  const handleSaveAll = async () => {
    try {
      setIsLoading(true);

      // All rows are now saved immediately when created, so this function only handles updates
      if (Object.keys(editedData).length === 0) {
        toast.info("No changes to save.");
        setIsLoading(false);
        return;
      }

      let updateLogEntries: ActivityLogPayload[] = [];

      const editedTopicsMissing = Object.entries(editedData).some(
        ([key, value]) =>
          key.endsWith("_topics") &&
          (typeof value !== "string" || value.trim() === "")
      );

      if (editedTopicsMissing) {
        toast.error("Please select a topic before saving your changes.");
        setIsLoading(false);
        return;
      }

      updateLogEntries = buildUpdateLogEntries(
        editedData,
        allReels,
        shoot,
        teamId
      );

      const reelsToUpdate = Object.entries(editedData).map(([key, value]) => {
        const [reelId, field] = key.split("_");
        return { id: reelId, [field]: value };
      });

      const updateResponse = await fetch("/api/reels", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reels: reelsToUpdate,
          teamId: teamId || shoot.team?.id || undefined,
        }),
      });

      if (!updateResponse.ok) throw new Error("Failed to update reels");

      // Delete reels marked for deletion
      if (deletedReelIds.length > 0) {
        const deleteResponse = await fetch("/api/reels", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reelIds: deletedReelIds }),
        });

        if (!deleteResponse.ok) throw new Error("Failed to delete reels");
      }

      const response = await fetch(`/api/reels?shootId=${shoot.id}`);
      if (response.ok) {
        const result = await response.json();
        const refreshedReels: Reel[] = (result.data || []).map(
          (reel: Reel) => ({
            ...reel,
            videoStatus:
              normalizeVideoStatusValue(
                typeof reel.videoStatus === "string"
                  ? reel.videoStatus
                  : undefined
              ) ||
              reel.videoStatus ||
              "not_started",
          })
        );
        setAllReels(refreshedReels);
      }

      const logEntriesToSend = updateLogEntries;

      if (logEntriesToSend.length > 0) {
        const logResults = await Promise.allSettled(
          logEntriesToSend.map((entry) =>
            fetch("/api/activity-logs", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                action: entry.action,
                entityType: entry.entityType,
                entityId: entry.entityId,
                description: entry.description,
                metadata: entry.metadata,
                oldValues: entry.oldValues,
                newValues: entry.newValues,
                teamId,
              }),
            })
          )
        );

        logResults.forEach((result) => {
          if (result.status === "rejected") {
            logger.error("Failed to log reel activity:", result.reason);
          }
        });
      }

      setHasUnsavedChanges(false);
      setEditedData({});
      setDeletedReelIds([]);
      router.refresh();
      if (onInventoryUpdated) {
        await onInventoryUpdated();
      }
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("client-inventory-updated", {
            detail: {
              clientId: shoot.client?.id ?? null,
              teamId,
            },
          })
        );
      }

      toast.success("Saved successfully!");
    } catch (error) {
      logger.error("Failed to save data:", error);
      toast.error("Failed to save data. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  const getDisplayValue = (
    rowId: string,
    field: string,
    originalValue: string | undefined
  ) => {
    // All reels are now in DB, so just check editedData
    const key = `${rowId}_${field}`;
    const editedValue = editedData[key];
    // If there's an edited value (including empty string), use it
    // Otherwise use the original value from DB
    if (editedValue !== undefined) {
      return editedValue;
    }
    // Return original value, but normalize empty strings to empty string (not undefined)
    return originalValue ?? "";
  };

  const handleAddRow = async () => {
    // Authorization check - prevent unauthorized actions
    if (!canPerformActions) {
      toast.error("You are not authorized to perform this action");
      return;
    }

    // Get topic from input
    const topicName = topicInput.trim();

    try {
      setIsAutoSaving(true);

      // Create reel in DB immediately with topic
      const reelData = {
        shootId: shoot.id,
        shootDate: shoot.date,
        topics: topicName || "", // Use topic from input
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
          teamId: teamId || shoot.team?.id,
        }),
      });

      if (createResponse.ok) {
        // Refresh from database to get the new reel - preserve scroll position
        await fetchReels(true);
        // Clear topic input
        setTopicInput("");
        toast.success("Row added successfully");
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

  // Auto-save function for reel changes (updates existing reels in DB)
  const autoSaveReelChanges = async () => {
    if (isAutoSaving) return;

    // Only auto-save if there are edits
    const hasChanges = Object.keys(editedData).length > 0;
    if (!hasChanges) return;

    try {
      setIsAutoSaving(true);

      // Process edited reels
      const reelsToUpdate = Object.keys(editedData).reduce((acc, key) => {
        const [reelId, field] = key.split("_");
        if (!acc[reelId]) {
          acc[reelId] = { id: reelId };
        }
        acc[reelId][field] = editedData[key];
        return acc;
      }, {} as Record<string, any>);

      // Update existing reels
      const updatePromises = Object.values(reelsToUpdate).map((reel: any) => {
        if (reel.id) {
          return fetch(`/api/reels/${reel.id}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              ...reel,
              id: reel.id,
            }),
          });
        }
        return Promise.resolve();
      });

      await Promise.all(updatePromises);

      // Auto-save handles updates to existing reels in DB

      // Clear edited data after saving
      setEditedData({});
      setHasUnsavedChanges(false);
    } catch (error) {
      logger.error("Auto-save error:", error);
      toast.error("Failed to auto-save changes");
    } finally {
      setIsAutoSaving(false);
    }
  };

  // Debounced auto-save for existing reel edits
  const triggerAutoSave = () => {
    if (autoSaveTimeout) {
      clearTimeout(autoSaveTimeout);
    }
    const timeout = setTimeout(() => {
      autoSaveReelChanges();
    }, 1000); // 1 second debounce
    setAutoSaveTimeout(timeout);
  };

  const applyReelPatch = (reelId: string, patch: Partial<Reel>) => {
    setAllReels((prev) =>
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
    if (!reelToDelete) return;

    const reelId = reelToDelete;
    const isDatabaseReel = !reelId.startsWith("temp_");

    // Store reel data for logging and rollback before removing from state
    const reel = allReels.find((r) => r.id === reelId);
    const previousReels = [...allReels];
    const previousReelOrder = [...reelOrder];
    const previousEditedData = { ...editedData };

    // Update UI immediately (optimistic update)
    setAllReels((prev) => prev.filter((reel) => reel.id !== reelId));

    // Remove from editedData
    setEditedData((prev) => {
      const updated: Record<string, string> = {};
      Object.entries(prev).forEach(([key, value]) => {
        const [id] = key.split("_");
        if (id !== reelId) {
          updated[key] = value;
        }
      });
      return updated;
    });

    // Remove from reelOrder if it exists
    setReelOrder((prev) => prev.filter((id) => id !== reelId));

    // Close dialog immediately
    setDeleteConfirmOpen(false);
    setReelToDelete(null);

    // Delete from database in the background (non-blocking)
    if (isDatabaseReel) {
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

          // Log the activity in the background
          const logTeamId = teamId || shoot.team?.id || undefined;
          fetch("/api/activity-logs", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "deleted",
              entityType: "reel",
              entityId: reelId,
              description: `Reel deleted from shoot "${shoot.title}"`,
              metadata: {
                reelId,
                shootId: shoot.id,
                shootTitle: shoot.title,
                topic: reel?.topics || "Unknown",
              },
              oldValues: {
                topics: reel?.topics,
                videoStatus: reel?.videoStatus,
                videoEditor: reel?.videoEditor,
              },
              teamId: logTeamId,
            }),
          }).catch((logError) => {
            logger.error("Failed to log deletion:", logError);
            // Don't block the UI if logging fails
          });
        })
        .catch((error) => {
          logger.error("Failed to delete reel:", error);
          toast.error(
            error instanceof Error ? error.message : "Failed to delete reel"
          );
          // Revert the optimistic update on error
          setAllReels(previousReels);
          setReelOrder(previousReelOrder);
          setEditedData(previousEditedData);
        });
    }
  };

  // Prevent drawer from closing when in edit mode
  const handleDrawerOpenChange = (newOpen: boolean) => {
    if (!newOpen && isEditMode) {
      toast.warning("Please exit edit mode before closing the drawer");
      return;
    }
    onOpenChange(newOpen);
  };

  return (
    <Drawer open={open} onOpenChange={handleDrawerOpenChange}>
      <DrawerContent className="max-h-[85vh]">
        <DrawerHeader>
          <DrawerTitle className="flex items-center space-x-2">
            <Camera className="h-5 w-5" />
            <span>{shoot.title} - Shoot Details</span>
          </DrawerTitle>
          <DrawerDescription>
            Manage and track reels for this shoot. Add topics and track work
            progress.
          </DrawerDescription>
        </DrawerHeader>

        <div ref={scrollContainerRef} className="px-4 pb-4 overflow-y-auto">
          <div className="mt-6 space-y-6">
            {/* Shoot Information Card */}
            <div className="border rounded-lg p-4 bg-gray-50">
              <div className="flex items-start justify-between">
                <div className="flex-1">
                  <h3 className="text-lg font-semibold mb-3">{shoot.title}</h3>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                    <div className="flex items-center gap-2">
                      <CalendarIcon className="h-4 w-4 text-gray-500" />
                      <div>
                        <p className="text-gray-500">Date</p>
                        <p className="font-medium">
                          {format(new Date(shoot.date), "MMM dd, yyyy")}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Camera className="h-4 w-4 text-gray-500" />
                      <div>
                        <p className="text-gray-500">Type</p>
                        <p className="font-medium">
                          {shoot.shootType === "outdoor" ? "Outdoor" : "Indoor"}
                        </p>
                      </div>
                    </div>
                    {shoot.duration && (
                      <div className="flex items-center gap-2">
                        <Clock className="h-4 w-4 text-gray-500" />
                        <div>
                          <p className="text-gray-500">Duration</p>
                          <p className="font-medium">
                            {shoot.duration === "full"
                              ? "Full Day"
                              : shoot.timeSlot === "forenoon"
                              ? "Morning"
                              : "Afternoon"}
                          </p>
                        </div>
                      </div>
                    )}
                    {shoot.location && (
                      <div className="flex items-center gap-2">
                        <MapPin className="h-4 w-4 text-gray-500" />
                        <div>
                          <p className="text-gray-500">Location</p>
                          <p className="font-medium">{shoot.location}</p>
                        </div>
                      </div>
                    )}
                    {shoot.client && (
                      <div className="flex items-center gap-2">
                        <div>
                          <p className="text-gray-500">Client</p>
                          <p className="font-medium">{shoot.client.name}</p>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex items-center justify-end gap-3">
              {isAutoSaving && (
                <span className="text-sm text-muted-foreground flex items-center gap-2">
                  <div className="h-4 w-4 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                  Auto-saving...
                </span>
              )}
              {canPerformActions && (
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
                    disabled={isLoading || isAutoSaving}
                  >
                    <Plus className="h-4 w-4 mr-2" />
                    Add Reel
                  </Button>
                  <Button
                    onClick={() => setIsEditMode(!isEditMode)}
                    variant={isEditMode ? "default" : "outline"}
                    disabled={isLoading || isAutoSaving}
                  >
                    <Edit className="h-4 w-4 mr-2" />
                    {isEditMode ? "Done" : "Edit"}
                  </Button>
                </div>
              )}
            </div>

            {/* Reels Table */}
            <div className="space-y-4">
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
                      <TableHead className="text-center">Shoot ID</TableHead>
                      <TableHead className="text-center">Shoot Date</TableHead>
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
                        const hasValidTopics =
                          reel.topics && reel.topics.trim() !== "";
                        const isNewReel = reel.id.startsWith("temp_");
                        const willBeDiscarded = isNewReel && !hasValidTopics;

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
                            className={
                              willBeDiscarded ? "bg-red-50 opacity-60" : ""
                            }
                          >
                            {isEditMode && (
                              <TableCell className="w-10"></TableCell>
                            )}
                            <TableCell className="font-mono text-sm">
                              {shoot.id.slice(-8)}
                            </TableCell>
                            <TableCell className="text-sm">
                              {reel.shootDate
                                ? new Date(reel.shootDate).toLocaleDateString()
                                : new Date(shoot.date).toLocaleDateString()}
                            </TableCell>

                            {/* Topics */}
                            <TableCell className="w-48">
                              {editingTopicId === reel.id ? (
                                <Input
                                  value={editingTopicValue}
                                  onChange={(e) =>
                                    setEditingTopicValue(e.target.value)
                                  }
                                  onBlur={() => {
                                    // Save the change when clicking outside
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
                                      // Save on Enter key
                                      handleValueChange(
                                        reel.id,
                                        "topics",
                                        editingTopicValue
                                      );
                                      setEditingTopicId(null);
                                      setEditingTopicValue("");
                                    } else if (e.key === "Escape") {
                                      // Cancel on Escape key
                                      setEditingTopicId(null);
                                      setEditingTopicValue("");
                                    }
                                  }}
                                  className={`h-8 text-sm ${
                                    isNewReel && !topicsValue
                                      ? "border-red-300 bg-red-50"
                                      : ""
                                  }`}
                                  autoFocus
                                  placeholder="Enter topic name"
                                />
                              ) : (
                                <div
                                  onDoubleClick={() => {
                                    setEditingTopicId(reel.id);
                                    setEditingTopicValue(topicsValue || "");
                                  }}
                                  className={`h-8 px-3 py-1.5 text-sm rounded-md border border-transparent hover:border-gray-300 hover:bg-gray-50 cursor-text flex items-center ${
                                    isNewReel && !topicsValue
                                      ? "border-red-300 bg-red-50"
                                      : ""
                                  }`}
                                  title="Double-click to edit"
                                >
                                  {topicsValue || (
                                    <span className="text-gray-400 italic">
                                      Double-click to add topic
                                    </span>
                                  )}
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

                            {/* Video Editor */}
                            <TableCell className="w-40">
                              <ReelEditorSelect
                                options={videoEditorOptions}
                                videoEditorId={reel.videoEditorId}
                                videoEditorUserName={reel.videoEditorUser?.name}
                                videoEditor={reel.videoEditor}
                                disabled={isEditMode}
                                onChange={(change) =>
                                  handleEditorChange(reel.id, change)
                                }
                              />
                            </TableCell>

                            {/* Video Status */}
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
                                disabled={isEditMode}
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

                            {/* Completed Date */}
                            <TableCell className="w-40">
                              <Popover>
                                <PopoverTrigger asChild>
                                  <Button
                                    variant="outline"
                                    className="h-8 text-sm w-full justify-start"
                                    disabled={isEditMode}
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
                                  <Calendar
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
                                    initialFocus
                                  />
                                </PopoverContent>
                              </Popover>
                            </TableCell>

                            {/* QC */}
                            <TableCell className="w-40">
                              <Select
                                value={qcValue || ""}
                                onValueChange={(value) =>
                                  handleValueChange(reel.id, "qc", value)
                                }
                                disabled={isEditMode}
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

                            {/* Delivered Date */}
                            <TableCell className="w-40">
                              <Popover>
                                <PopoverTrigger asChild>
                                  <Button
                                    variant="outline"
                                    className="h-8 text-sm w-full justify-start"
                                    disabled={isEditMode}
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
                                  <Calendar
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
                                    initialFocus
                                  />
                                </PopoverContent>
                              </Popover>
                            </TableCell>

                            {/* Posted By */}
                            <TableCell className="w-40">
                              <Select
                                value={postedByValue || ""}
                                onValueChange={(value) =>
                                  handleValueChange(reel.id, "postedBy", value)
                                }
                                disabled={isEditMode}
                              >
                                <SelectTrigger className="h-8 text-sm">
                                  <SelectValue placeholder="Select manager" />
                                </SelectTrigger>
                                <SelectContent>
                                  {socialMediaManagers
                                    .filter((manager) => manager.name)
                                    .map((manager) => (
                                    <SelectItem
                                      key={manager.id}
                                      value={manager.name}
                                    >
                                      {manager.name}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </TableCell>

                            {/* Posted Date */}
                            <TableCell className="w-40">
                              <Popover>
                                <PopoverTrigger asChild>
                                  <Button
                                    variant="outline"
                                    className="h-8 text-sm w-full justify-start"
                                    disabled={isEditMode}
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
                                  <Calendar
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
                                    initialFocus
                                  />
                                </PopoverContent>
                              </Popover>
                            </TableCell>

                            {/* Video */}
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
                                    disabled={isEditMode}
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
                                    disabled={isEditMode}
                                    title="Replace video"
                                    className="h-8 w-8 p-0 flex-shrink-0"
                                    onClick={() => videoInputRefs.current[reel.id]?.click()}
                                  >
                                    <Upload className="h-3.5 w-3.5" />
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    disabled={isEditMode}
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
                                    disabled={isEditMode}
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

                            {/* Actions */}
                            <TableCell>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => handleDeleteRow(reel.id)}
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
                  dropAnimation={null}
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
                              width: "max-content",
                              minWidth: "100%",
                              pointerEvents: "none",
                              cursor: "grabbing",
                              transform: "translateY(-190px)",
                            }}
                          >
                            <Table>
                              <TableBody>
                                <TableRow className="bg-white">
                                  {isEditMode && (
                                    <TableCell className="w-10">
                                      <div className="p-1.5">
                                        <GripVertical className="h-4 w-4 text-gray-400" />
                                      </div>
                                    </TableCell>
                                  )}
                                  <TableCell className="font-mono text-sm">
                                    {shoot?.id?.slice(-8) || "N/A"}
                                  </TableCell>
                                  <TableCell className="text-sm">
                                    {activeReel.shootDate
                                      ? new Date(
                                          activeReel.shootDate
                                        ).toLocaleDateString()
                                      : new Date(
                                          shoot.date
                                        ).toLocaleDateString()}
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
                                        {getVideoStatusLabel(videoStatusValue)}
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
            </div>
          </div>
        </div>
      </DrawerContent>

      {/* Delete Confirmation Dialog */}
      <AlertDialog open={deleteConfirmOpen} onOpenChange={setDeleteConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirm Deletion</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete this row? This action cannot be
              undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDeleteRow}>
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Drawer>
  );
}
