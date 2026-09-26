import { useCallback, useEffect, useMemo, useState } from "react";
import { logger } from "@/lib/logger";
import { useAblyChannel } from "@/contexts/ably-provider";
import type { ReactNode } from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import {
  Archive,
  Calendar,
  Camera,
  ExternalLink,
  Mail,
  MapPin,
  Phone,
  Play,
  Send,
  TrendingUp,
  Users,
  Video,
  X,
  XCircle,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { addMonths, subMonths } from "date-fns";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ClientShootDrawer } from "@/components/teams/client-shoot-drawer";
import {
  ClientApprovalBadge,
  ClientApprovalNote,
} from "@/components/teams/client-approval-badge";
import { ShootPipelineCards } from "@/components/teams/shoot-pipeline-cards";
import { format } from "date-fns";
import { useRouter } from "next/navigation";

interface ClientInlinePanelProps {
  clientId: string;
  onClose?: () => void;
  refreshKey?: number;
  hideUpcomingShoots?: boolean;
  hidePipelineCards?: boolean; // New prop to hide pipeline cards section
  customSection?: ReactNode;
}

interface ClientDetails {
  id: string;
  name: string;
  email: string;
  company?: string | null;
  phone?: string | null;
  address?: string | null;
  niche?: string | null;
  inventoryVideos?: number | null;
  team?: {
    id: string;
    name: string;
  } | null;
  shoots?: Array<{
    id: string;
    title: string;
    date: string;
    status: string;
    location?: string | null;
    duration?: string | null;
    timeSlot?: string | null;
    shootType?: string | null;
    team?: {
      name: string;
    } | null;
  }>;
  reels?: Array<{
    id: string;
    topics: string;
    videoStatus?: string | null;
    deliveredDate?: string | null;
    postedDate?: string | null;
    completedDate?: string | null;
    shootDate?: string | null;
    writersName?: string | null;
    videoEditor?: string | null;
    qc?: string | null;
    postedBy?: string | null;
    link?: string | null;
    clientApprovalStatus?: "approved" | "changes_requested" | null;
    clientApprovalNote?: string | null;
    shoot?: {
      id: string;
      title?: string | null;
      date?: string | null;
    } | null;
  }>;
}

type ClientShoot = NonNullable<ClientDetails["shoots"]>[number];

function PanelSkeleton() {
  return (
    <Card className="border">
      <CardHeader className="space-y-4">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <Skeleton className="h-12 w-12 rounded-full" />
            <div className="space-y-2">
              <Skeleton className="h-5 w-48" />
              <Skeleton className="h-4 w-32" />
            </div>
          </div>
          <Skeleton className="h-9 w-9 rounded-full" />
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
          {Array.from({ length: 6 }).map((_, index) => (
            <div
              key={index}
              className="rounded-lg border bg-muted/40 p-4 flex flex-col space-y-2"
            >
              <Skeleton className="h-4 w-16" />
              <Skeleton className="h-6 w-20" />
            </div>
          ))}
        </div>
      </CardHeader>
      <CardContent className="space-y-8">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-3">
            <Skeleton className="h-5 w-36" />
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="flex items-center gap-3">
                <Skeleton className="h-5 w-5 rounded-full" />
                <Skeleton className="h-4 w-48" />
              </div>
            ))}
          </div>
          <div className="space-y-3">
            <Skeleton className="h-5 w-40" />
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="flex items-center gap-3">
                <Skeleton className="h-5 w-5 rounded-full" />
                <Skeleton className="h-4 w-48" />
              </div>
            ))}
          </div>
        </div>
        <div className="space-y-3">
          <Skeleton className="h-5 w-48" />
          <div className="rounded-lg border">
            <div className="divide-y">
              {Array.from({ length: 3 }).map((_, index) => (
                <div key={index} className="p-4 space-y-2">
                  <Skeleton className="h-4 w-56" />
                  <Skeleton className="h-3 w-32" />
                </div>
              ))}
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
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

const getTimeLabel = (shoot?: ClientShoot) => {
  if (!shoot) return "TBD";
  if (shoot.duration === "full") return "Full Day";
  if (shoot.duration === "half") {
    if (shoot.timeSlot === "forenoon") return "Forenoon";
    if (shoot.timeSlot === "afternoon") return "Afternoon";
  }
  return "TBD";
};

const resolveShootStatus = (shoot?: ClientShoot) => {
  if (!shoot) return "scheduled";
  const status = shoot.status?.toLowerCase();
  if (status && ["completed", "cancelled", "postponed"].includes(status)) {
    return shoot.status || status;
  }

  if (shoot?.date) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const shootDate = new Date(shoot.date);
    shootDate.setHours(0, 0, 0, 0);
    if (shootDate < today) {
      return "missed";
    }
  }

  return shoot.status || "scheduled";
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

export function ClientInlinePanel({
  clientId,
  onClose,
  refreshKey,
  hideUpcomingShoots = false,
  hidePipelineCards = false,
  customSection,
}: ClientInlinePanelProps) {
  const router = useRouter();
  const [client, setClient] = useState<ClientDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedShootId, setSelectedShootId] = useState<string | null>(null);
  const [shootDrawerOpen, setShootDrawerOpen] = useState(false);

  // Pipeline state
  const [pipelineShoots, setPipelineShoots] = useState<any[]>([]);
  const [pipelineTeamMembers, setPipelineTeamMembers] = useState<any[]>([]);
  const [pipelineDeadlines, setPipelineDeadlines] = useState<any[]>([]);
  const [pipelineLoading, setPipelineLoading] = useState(false);

  // Pagination state
  const [allShootsPage, setAllShootsPage] = useState(1);
  const [deliveredReelsPage, setDeliveredReelsPage] = useState(1);
  const [stashedReelsPage, setStashedReelsPage] = useState(1);
  const [deliveredReelsMonth, setDeliveredReelsMonth] = useState(new Date()); // Month filter for delivered reels
  const itemsPerPage = 10;

  const handleOpenShootDrawer = (shootId: string) => {
    setSelectedShootId(shootId);
    setShootDrawerOpen(true);
  };

  const handleShootDrawerChange = (open: boolean) => {
    setShootDrawerOpen(open);
    if (!open) {
      setSelectedShootId(null);
    }
  };

  const fetchClient = useCallback(async () => {
    if (!clientId) return;
    try {
      setLoading(true);
      const response = await fetch(`/api/clients/${clientId}`);
      if (!response.ok) throw new Error("Failed to fetch client");
      const data = await response.json();
      if (data?.success) setClient(data.data);
      else throw new Error(data?.error || "Failed to fetch client");
    } catch (error) {
      logger.error("Failed to load client:", error);
      setClient(null);
    } finally {
      setLoading(false);
    }
  }, [clientId]);

  useEffect(() => {
    if (clientId) fetchClient();
  }, [clientId, refreshKey, fetchClient]);

  // When the reels drawer is open, skip refetch so the drawer doesn’t refresh/close
  useAblyChannel(
    clientId ? `reels:client:${clientId}` : "",
    useCallback(() => {
      if (!shootDrawerOpen) fetchClient();
    }, [fetchClient, shootDrawerOpen]),
  );

  useEffect(() => {
    setSelectedShootId(null);
    setShootDrawerOpen(false);
    // Reset pagination when client changes
    setAllShootsPage(1);
    setDeliveredReelsPage(1);
    setStashedReelsPage(1);
    setDeliveredReelsMonth(new Date()); // Reset to current month when client changes
  }, [clientId]);

  // Navigate month function - only allow backward navigation (past months)
  const navigateDeliveredReelsMonth = (direction: "prev" | "next") => {
    setDeliveredReelsMonth((current) => {
      if (direction === "prev") {
        return subMonths(current, 1);
      } else {
        // Only allow forward if we haven't reached current month
        const nextMonth = addMonths(current, 1);
        const now = new Date();
        const currentMonthStart = new Date(
          now.getFullYear(),
          now.getMonth(),
          1
        );
        const nextMonthStart = new Date(
          nextMonth.getFullYear(),
          nextMonth.getMonth(),
          1
        );

        // Allow going forward only if next month is still in the past or current month
        if (nextMonthStart <= currentMonthStart) {
          return nextMonth;
        }
        return current; // Stay at current if trying to go beyond current month
      }
    });
  };

  // Check if we can navigate forward (only allow if not at current/future month)
  const canNavigateForward = useMemo(() => {
    const now = new Date();
    const currentMonthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const selectedMonthStart = new Date(
      deliveredReelsMonth.getFullYear(),
      deliveredReelsMonth.getMonth(),
      1
    );
    return selectedMonthStart < currentMonthStart;
  }, [deliveredReelsMonth]);

  // Fetch pipeline data for client
  useEffect(() => {
    const fetchPipelineData = async () => {
      if (!client?.id) return;

      try {
        setPipelineLoading(true);

        // Fetch shoots for this client
        const shootsResponse = await fetch(`/api/shoots?clientId=${client.id}`);
        const shootsJson = await shootsResponse.json();
        const allShoots = shootsJson.data || [];

        // Filter to only active/ongoing shoots (same logic as ShootPipelineCards)
        const activeShoots = allShoots.filter((shoot: any) => {
          // Get stages for this shoot
          const stages = shoot.shootStages || [];
          const progress =
            stages.length > 0
              ? Math.round(
                  (stages.filter((s: any) => s.status === "completed").length /
                    7) *
                    100
                )
              : 0;

          const effectiveStatus = shoot.status || "scheduled";
          const isFullyCompleted =
            progress === 100 && effectiveStatus === "completed";

          return (
            !isFullyCompleted &&
            progress < 100 &&
            effectiveStatus !== "cancelled" &&
            effectiveStatus !== "missed"
          );
        });

        setPipelineShoots(
          activeShoots.map((shoot: any) => ({
            id: shoot.id,
            title: shoot.title || "Untitled Shoot",
            date: shoot.date,
            status: shoot.status,
            client: {
              id: shoot.client?.id || client.id,
              name: shoot.client?.name || client.name,
              requiresTopicsApproval:
                shoot.client?.requiresTopicsApproval ?? false,
            },
            team: {
              name: shoot.team?.name || "Unknown Team",
              color: shoot.team?.color || "#3b82f6",
            },
            stages: shoot.shootStages?.map((stage: any) => ({
              id: stage.id,
              stage: stage.stage,
              status: stage.status || "not_started",
              dueDate: stage.dueDate,
              completedAt: stage.completedAt,
              notes: stage.notes,
              blockers: stage.blockers || [],
              assignedTo: stage.assignedTo
                ? {
                    id: stage.assignedTo.id,
                    name: stage.assignedTo.name || "",
                    email: stage.assignedTo.email || "",
                  }
                : undefined,
            })),
            shootStages: shoot.shootStages?.map((stage: any) => ({
              id: stage.id,
              stage: stage.stage,
              status: stage.status || "not_started",
              dueDate: stage.dueDate,
              completedAt: stage.completedAt,
              notes: stage.notes,
              blockers: stage.blockers || [],
              assignedTo: stage.assignedTo
                ? {
                    id: stage.assignedTo.id,
                    name: stage.assignedTo.name || "",
                    email: stage.assignedTo.email || "",
                  }
                : undefined,
            })),
          }))
        );

        // Get unique team IDs from shoots
        const teamIds = [
          ...new Set(activeShoots.map((s: any) => s.teamId).filter(Boolean)),
        ];

        // Fetch team members from all teams
        const allTeamMembers: any[] = [];
        for (const teamId of teamIds) {
          try {
            const teamResponse = await fetch(`/api/teams/${teamId}`);
            const teamJson = await teamResponse.json();
            const members = teamJson.data?.members || [];
            allTeamMembers.push(
              ...members
                .map((m: any) => {
                  const user = m.user || m;
                  return {
                    id: user.id,
                    name: user.name || user.email?.split("@")[0] || "Unknown",
                    email: user.email || "",
                  };
                })
                .filter((m: any) => m.id && m.email)
            );
          } catch (error) {
            logger.error(`Failed to fetch team ${teamId} members:`, error);
          }
        }

        // Remove duplicates
        const uniqueMembers = Array.from(
          new Map(allTeamMembers.map((m) => [m.id, m])).values()
        );
        setPipelineTeamMembers(uniqueMembers);

        // Fetch deadlines for this client's shoots
        const shootIds = activeShoots.map((s: any) => s.id).join(",");
        if (shootIds) {
          const deadlinesResponse = await fetch(
            `/api/deadlines?shootIds=${shootIds}`
          );
          const deadlinesJson = await deadlinesResponse.json();
          setPipelineDeadlines(
            (deadlinesJson.data || []).map((deadline: any) => ({
              id: deadline.id,
              title: deadline.title,
              type: deadline.type,
              dueDate: deadline.dueDate,
              shootId: deadline.shootId,
              status: deadline.priority,
              metadata: deadline.metadata,
              shoot: deadline.shoot,
            }))
          );
        } else {
          setPipelineDeadlines([]);
        }
      } catch (error) {
        logger.error("Failed to fetch pipeline data:", error);
      } finally {
        setPipelineLoading(false);
      }
    };

    if (client?.id) {
      fetchPipelineData();
    }
    // client.name omitted to avoid refetch on every name change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client?.id]);

  const stats = useMemo(() => {
    if (!client) return null;
    const totalShoots = client.shoots?.length ?? 0;
    const upcomingShoots =
      client.shoots?.filter((shoot) => {
        const shootDate = new Date(shoot.date);
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        return shootDate >= today;
      }).length ?? 0;
    const completedShoots =
      client.shoots?.filter(
        (shoot) => shoot.status?.toLowerCase() === "completed"
      ).length ?? 0;
    const cancelledShoots =
      client.shoots?.filter(
        (shoot) => shoot.status?.toLowerCase() === "cancelled"
      ).length ?? 0;

    return {
      totalShoots,
      upcomingShoots,
      completedShoots,
      cancelledShoots,
      inventoryVideos: client.inventoryVideos ?? 0,
    };
  }, [client]);

  const statusCounts = useMemo(
    () =>
      (client?.reels ?? []).reduce(
        (acc, reel) => {
          const status = (reel.videoStatus || "").toLowerCase();
          if (status === "stashed") {
            acc.stashed += 1;
          } else if (
            status === "posted" ||
            status === "delivered" ||
            status === "published"
          ) {
            acc.posted += 1;
          } else if (status === "in editing" || status === "in_editing") {
            acc.inEditing += 1;
          } else if (status === "not started" || status === "not_started") {
            acc.notStarted += 1;
          }
          return acc;
        },
        {
          notStarted: 0,
          inEditing: 0,
          stashed: 0,
          posted: 0,
        }
      ),
    [client?.reels]
  );

  // Helper function to get effective date for a reel (similar to client details page)
  const getReelEffectiveDate = (
    reel: ClientDetails["reels"][number]
  ): Date | null => {
    const candidates = [
      reel.postedDate,
      reel.deliveredDate,
      reel.completedDate,
      reel.shootDate,
    ];

    for (const candidate of candidates) {
      if (!candidate) continue;
      const date = new Date(candidate);
      if (!Number.isNaN(date.getTime())) {
        return date;
      }
    }

    return null;
  };

  // All delivered reels (no month filter)
  const deliveredReelsAll = useMemo(() => {
    const reels = client?.reels ?? [];
    return reels
      .filter((reel) => {
        const status = (reel.videoStatus || "").toLowerCase();
        return status === "posted";
      })
      .sort((a, b) => {
        const getComparableTime = (reel: (typeof reels)[number]) => {
          const posted = reel.postedDate
            ? new Date(reel.postedDate).getTime()
            : 0;
          const delivered = reel.deliveredDate
            ? new Date(reel.deliveredDate).getTime()
            : 0;
          const completed = reel.completedDate
            ? new Date(reel.completedDate).getTime()
            : 0;
          return Math.max(posted, delivered, completed);
        };
        return getComparableTime(b) - getComparableTime(a);
      });
  }, [client?.reels]);

  // Filtered delivered reels for selected month
  const deliveredReels = useMemo(() => {
    if (!client) return [];
    return deliveredReelsAll.filter((reel) => {
      const effectiveDate = getReelEffectiveDate(reel) ?? new Date();
      return (
        effectiveDate.getMonth() === deliveredReelsMonth.getMonth() &&
        effectiveDate.getFullYear() === deliveredReelsMonth.getFullYear()
      );
    });
  }, [deliveredReelsAll, deliveredReelsMonth, client]);

  // Reset pagination when month changes (after deliveredReels is defined)
  useEffect(() => {
    setDeliveredReelsPage(1);
  }, [deliveredReelsMonth, deliveredReels.length]);

  const stashedReels = useMemo(() => {
    const reels = client?.reels ?? [];
    return reels
      .filter((reel) => (reel.videoStatus || "").toLowerCase() === "stashed")
      .sort((a, b) => {
        const getComparableTime = (reel: (typeof reels)[number]) => {
          const stashed = reel.completedDate
            ? new Date(reel.completedDate).getTime()
            : 0;
          const delivered = reel.deliveredDate
            ? new Date(reel.deliveredDate).getTime()
            : 0;
          const posted = reel.postedDate
            ? new Date(reel.postedDate).getTime()
            : 0;
          return Math.max(stashed, delivered, posted);
        };
        return getComparableTime(b) - getComparableTime(a);
      });
  }, [client?.reels]);

  const upcomingShoots = useMemo(() => {
    if (!client?.shoots) return [];
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    return client.shoots
      .filter((shoot) => {
        if (!shoot.date) return false;
        const shootDate = new Date(shoot.date);
        shootDate.setHours(0, 0, 0, 0);
        return shootDate >= today;
      })
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  }, [client?.shoots]);

  const allShoots = useMemo(() => {
    if (!client?.shoots) return [];
    return [...client.shoots].sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
    );
  }, [client?.shoots]);

  // Paginated data
  const paginatedAllShoots = useMemo(() => {
    const start = (allShootsPage - 1) * itemsPerPage;
    const end = start + itemsPerPage;
    return allShoots.slice(start, end);
  }, [allShoots, allShootsPage]);

  const paginatedDeliveredReels = useMemo(() => {
    const start = (deliveredReelsPage - 1) * itemsPerPage;
    const end = start + itemsPerPage;
    return deliveredReels.slice(start, end);
  }, [deliveredReels, deliveredReelsPage]);

  const paginatedStashedReels = useMemo(() => {
    const start = (stashedReelsPage - 1) * itemsPerPage;
    const end = start + itemsPerPage;
    return stashedReels.slice(start, end);
  }, [stashedReels, stashedReelsPage]);

  // Calculate total pages
  const allShootsTotalPages = Math.ceil(allShoots.length / itemsPerPage);
  const deliveredReelsTotalPages = Math.ceil(
    deliveredReels.length / itemsPerPage
  );
  const stashedReelsTotalPages = Math.ceil(stashedReels.length / itemsPerPage);

  const metrics = useMemo(() => {
    if (!client) return [];
    return [
      {
        label: "Inventory Videos",
        value: stats?.inventoryVideos ?? 0,
        Icon: Video,
      },
      {
        label: "Total Shoots",
        value: stats?.totalShoots ?? 0,
        Icon: Camera,
      },
      {
        label: "Cancelled Shoots",
        value: stats?.cancelledShoots ?? 0,
        Icon: XCircle,
      },
      {
        label: "Completed Shoots",
        value: stats?.completedShoots ?? 0,
        Icon: TrendingUp,
      },
      {
        label: "Stashed Reels",
        value: statusCounts.stashed,
        Icon: Archive,
      },
      {
        label: "Posted Reels",
        value: statusCounts.posted,
        Icon: Send,
      },
    ];
  }, [client, stats, statusCounts]);

  if (loading) {
    return <PanelSkeleton />;
  }

  if (!client) {
    return (
      <>
        <Card className="border bg-muted/20">
          <CardHeader>
            <CardTitle>Client unavailable</CardTitle>
            <CardDescription>
              Something went wrong while loading the client details.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button variant="outline" onClick={onClose}>
              Close
            </Button>
          </CardContent>
        </Card>
        <ClientShootDrawer
          open={shootDrawerOpen}
          shootId={selectedShootId}
          onOpenChange={handleShootDrawerChange}
        />
      </>
    );
  }

  return (
    <>
      <Card className="border">
        <CardHeader>
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-3">
              <Avatar className="h-12 w-12">
                <AvatarFallback className="bg-primary text-primary-foreground">
                  {client.name?.charAt(0).toUpperCase() ||
                    client.email?.charAt(0).toUpperCase()}
                </AvatarFallback>
              </Avatar>
              <div>
                <CardTitle className="text-xl">{client.name}</CardTitle>
                <CardDescription className="text-sm">
                  {client.company || "No company info"}
                </CardDescription>
                {client.team?.name && (
                  <Badge variant="secondary" className="mt-2">
                    Team {client.team.name}
                  </Badge>
                )}
              </div>
            </div>
            {onClose && (
              <Button
                variant="ghost"
                size="icon"
                onClick={onClose}
                className="h-9 w-9"
              >
                <X className="h-4 w-4" />
              </Button>
            )}
          </div>

          {metrics.length > 0 && (
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4 mt-6">
              {metrics.map(({ label, value, Icon }) => (
                <div key={label} className="rounded-lg border bg-muted/40 p-4">
                  <p className="text-xs text-muted-foreground flex items-center gap-2">
                    <Icon className="h-4 w-4" />
                    {label}
                  </p>
                  <p className="text-2xl font-semibold mt-2">{value}</p>
                </div>
              ))}
            </div>
          )}
        </CardHeader>

        <CardContent className="space-y-8">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-4">
              <h3 className="font-semibold text-lg">Contact Information</h3>
              <div className="space-y-2 text-sm text-muted-foreground">
                <div className="flex items-center gap-2">
                  <Mail className="h-4 w-4 text-primary" />
                  <a
                    href={`mailto:${client.email}`}
                    className="hover:underline text-foreground"
                  >
                    {client.email}
                  </a>
                </div>
                {client.phone && (
                  <div className="flex items-center gap-2">
                    <Phone className="h-4 w-4 text-primary" />
                    <span className="text-foreground">{client.phone}</span>
                  </div>
                )}
                {client.address && (
                  <div className="flex items-center gap-2">
                    <MapPin className="h-4 w-4 text-primary" />
                    <span className="text-foreground">{client.address}</span>
                  </div>
                )}
                {client.niche && (
                  <div className="flex items-center gap-2">
                    <Users className="h-4 w-4 text-primary" />
                    <span className="text-foreground">
                      Niche: {client.niche}
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-4">
              <h3 className="font-semibold text-lg">Summary</h3>
              <div className="rounded-lg border bg-muted/30 p-4 space-y-3 text-sm text-muted-foreground">
                <div className="flex items-center justify-between">
                  <span>Primary Team</span>
                  <span className="font-medium text-foreground">
                    {client.team?.name || "Not assigned"}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span>Last Updated</span>
                  <span className="font-medium text-foreground">
                    {client.shoots && client.shoots.length > 0
                      ? formatDateValue(
                          [...client.shoots].sort(
                            (a, b) =>
                              new Date(b.date).getTime() -
                              new Date(a.date).getTime()
                          )[0].date
                        )
                      : "No shoots yet"}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span>Active Projects</span>
                  <span className="font-medium text-foreground">
                    {stats?.upcomingShoots ?? 0}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {hideUpcomingShoots ? (
            customSection || null
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-lg">Upcoming Shoots</h3>
                <Badge variant="secondary">
                  {upcomingShoots.length} upcoming
                </Badge>
              </div>
              <div className="rounded-lg border">
                {upcomingShoots.length > 0 ? (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Shoot ID</TableHead>
                        <TableHead>Date</TableHead>
                        <TableHead>Time</TableHead>
                        <TableHead>Title</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Location</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {upcomingShoots.map((shoot) => {
                        const effectiveStatus = resolveShootStatus(shoot);
                        return (
                          <TableRow
                            key={shoot.id}
                            className="cursor-pointer hover:bg-muted/30"
                            onClick={() => handleOpenShootDrawer(shoot.id)}
                          >
                            <TableCell className="font-mono text-sm">
                              {shoot.id.slice(-8)}
                            </TableCell>
                            <TableCell>{formatDateValue(shoot.date)}</TableCell>
                            <TableCell>{getTimeLabel(shoot)}</TableCell>
                            <TableCell className="font-medium">
                              {shoot.title}
                            </TableCell>
                            <TableCell>
                              <Badge
                                variant="secondary"
                                className={getStatusBadgeClass(effectiveStatus)}
                              >
                                {effectiveStatus}
                              </Badge>
                            </TableCell>
                            <TableCell>{shoot.location || "TBD"}</TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                ) : (
                  <div className="p-6 text-center text-muted-foreground">
                    No upcoming shoots scheduled.
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-lg">All Shoots</h3>
              <Badge variant="secondary">{allShoots.length} total</Badge>
            </div>
            <div className="rounded-lg border">
              {allShoots.length > 0 ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Shoot ID</TableHead>
                      <TableHead>Date</TableHead>
                      <TableHead>Time</TableHead>
                      <TableHead>Title</TableHead>
                      <TableHead>Location</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {paginatedAllShoots.map((shoot) => {
                      const effectiveStatus = resolveShootStatus(shoot);
                      return (
                        <TableRow
                          key={shoot.id}
                          className="cursor-pointer hover:bg-muted/30"
                          onClick={() => handleOpenShootDrawer(shoot.id)}
                        >
                          <TableCell className="font-mono text-sm">
                            {shoot.id.slice(-8)}
                          </TableCell>
                          <TableCell>{formatDateValue(shoot.date)}</TableCell>
                          <TableCell>{getTimeLabel(shoot)}</TableCell>
                          <TableCell className="font-medium">
                            {shoot.title}
                          </TableCell>
                          <TableCell>{shoot.location || "TBD"}</TableCell>
                          <TableCell>
                            <Badge
                              variant="secondary"
                              className={getStatusBadgeClass(effectiveStatus)}
                            >
                              {effectiveStatus}
                            </Badge>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              ) : (
                <div className="p-6 text-center text-muted-foreground">
                  No shoots recorded yet.
                </div>
              )}
            </div>

            {/* Pagination for All Shoots */}
            {allShoots.length > itemsPerPage && (
              <div className="flex items-center justify-between mt-4">
                <div className="text-sm text-muted-foreground">
                  Showing {(allShootsPage - 1) * itemsPerPage + 1} to{" "}
                  {Math.min(allShootsPage * itemsPerPage, allShoots.length)} of{" "}
                  {allShoots.length} shoots
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setAllShootsPage((p) => Math.max(1, p - 1))}
                    disabled={allShootsPage === 1}
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  <div className="flex items-center gap-1">
                    {Array.from(
                      { length: allShootsTotalPages },
                      (_, i) => i + 1
                    ).map((page) => (
                      <Button
                        key={page}
                        variant={allShootsPage === page ? "default" : "outline"}
                        size="sm"
                        onClick={() => setAllShootsPage(page)}
                        className="w-8 h-8 p-0"
                      >
                        {page}
                      </Button>
                    ))}
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setAllShootsPage((p) =>
                        Math.min(allShootsTotalPages, p + 1)
                      )
                    }
                    disabled={allShootsPage === allShootsTotalPages}
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            )}
          </div>

          {/* Shoot Pipeline Cards - Hidden for social media managers */}
          {client?.team?.id && !hidePipelineCards && (
            <div className="space-y-4">
              {pipelineLoading ? (
                <Card>
                  <CardContent className="text-center py-12">
                    <p className="text-gray-500">Loading pipeline data...</p>
                  </CardContent>
                </Card>
              ) : (
                <ShootPipelineCards
                  shoots={pipelineShoots}
                  teamMembers={pipelineTeamMembers}
                  deadlines={pipelineDeadlines}
                  teamId={client.team.id}
                  clientId={client.id}
                  onStagesUpdated={async () => {
                    // Refresh client data
                    const response = await fetch(`/api/clients/${clientId}`);
                    if (response.ok) {
                      const data = await response.json();
                      if (data?.success) {
                        setClient(data.data);
                      }
                    }
                  }}
                  canPerformActions={true}
                  showArchived={false}
                />
              )}
            </div>
          )}

          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-lg flex items-center gap-2">
                <Play className="h-5 w-5 text-primary" />
                Delivered Reels
              </h3>
              <div className="flex items-center gap-3">
                {deliveredReelsAll.length > 0 ? (
                  <Badge variant="outline">
                    {deliveredReels.length} posted
                  </Badge>
                ) : (
                  <Badge variant="outline">0 posted</Badge>
                )}
                <div className="flex items-center space-x-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => navigateDeliveredReelsMonth("prev")}
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  <span className="text-sm font-medium min-w-[120px] text-center">
                    {deliveredReelsMonth.toLocaleDateString("en-US", {
                      month: "long",
                      year: "numeric",
                    })}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => navigateDeliveredReelsMonth("next")}
                    disabled={!canNavigateForward}
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </div>
            <div className="rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Shoot ID</TableHead>
                    <TableHead>Shoot Date</TableHead>
                    <TableHead>Topic</TableHead>
                    <TableHead>Writer</TableHead>
                    <TableHead>Video Editor</TableHead>
                    <TableHead>Video Status</TableHead>
                    <TableHead>Completed Date</TableHead>
                    <TableHead>QC</TableHead>
                    <TableHead>Delivered Date</TableHead>
                    <TableHead>Posted Date</TableHead>
                    <TableHead>Posted By</TableHead>
                    <TableHead>Link</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {paginatedDeliveredReels.length > 0 ? (
                    paginatedDeliveredReels.map((reel) => {
                      const status = (reel.videoStatus || "").toLowerCase();
                      return (
                        <TableRow key={reel.id}>
                          <TableCell className="font-mono text-sm">
                            {reel.id.slice(-8)}
                          </TableCell>
                          <TableCell>
                            {formatDateValue(reel.shootDate)}
                          </TableCell>
                          <TableCell className="font-medium">
                            {reel.topics || "Untitled Reel"}
                            <div>
                              <ClientApprovalBadge
                                status={reel.clientApprovalStatus}
                                note={reel.clientApprovalNote}
                              />
                            </div>
                            <ClientApprovalNote
                              status={reel.clientApprovalStatus}
                              note={reel.clientApprovalNote}
                            />
                          </TableCell>
                          <TableCell>
                            {reel.writersName &&
                            reel.writersName.trim().length > 0
                              ? reel.writersName
                              : "—"}
                          </TableCell>
                          <TableCell>
                            {reel.videoEditor &&
                            reel.videoEditor.trim().length > 0
                              ? reel.videoEditor
                              : "—"}
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant={
                                status === "posted" ? "default" : "secondary"
                              }
                            >
                              {formatStatusLabel(reel.videoStatus)}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            {formatDateValue(reel.completedDate)}
                          </TableCell>
                          <TableCell>
                            {reel.qc && reel.qc.trim().length > 0
                              ? reel.qc
                              : "—"}
                          </TableCell>
                          <TableCell>
                            {formatDateValue(reel.deliveredDate)}
                          </TableCell>
                          <TableCell>
                            {formatDateValue(reel.postedDate)}
                          </TableCell>
                          <TableCell>
                            {reel.postedBy && reel.postedBy.trim().length > 0
                              ? reel.postedBy
                              : "—"}
                          </TableCell>
                          <TableCell>
                            {reel.link ? (
                              <a
                                href={reel.link}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-primary hover:underline"
                              >
                                View
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            ) : (
                              "—"
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })
                  ) : (
                    <TableRow>
                      <TableCell
                        colSpan={12}
                        className="py-6 text-center text-muted-foreground"
                      >
                        No reels have been posted yet.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>

            {/* Pagination for Delivered Reels */}
            {deliveredReels.length > itemsPerPage && (
              <div className="flex items-center justify-between mt-4">
                <div className="text-sm text-muted-foreground">
                  Showing {(deliveredReelsPage - 1) * itemsPerPage + 1} to{" "}
                  {Math.min(
                    deliveredReelsPage * itemsPerPage,
                    deliveredReels.length
                  )}{" "}
                  of {deliveredReels.length} reels
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setDeliveredReelsPage((p) => Math.max(1, p - 1))
                    }
                    disabled={deliveredReelsPage === 1}
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  <div className="flex items-center gap-1">
                    {Array.from(
                      { length: deliveredReelsTotalPages },
                      (_, i) => i + 1
                    ).map((page) => (
                      <Button
                        key={page}
                        variant={
                          deliveredReelsPage === page ? "default" : "outline"
                        }
                        size="sm"
                        onClick={() => setDeliveredReelsPage(page)}
                        className="w-8 h-8 p-0"
                      >
                        {page}
                      </Button>
                    ))}
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setDeliveredReelsPage((p) =>
                        Math.min(deliveredReelsTotalPages, p + 1)
                      )
                    }
                    disabled={deliveredReelsPage === deliveredReelsTotalPages}
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            )}
          </div>

          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-lg flex items-center gap-2">
                <Archive className="h-5 w-5 text-primary" />
                Stashed Reels
              </h3>
              <Badge variant="outline">{statusCounts.stashed} stashed</Badge>
            </div>
            <div className="rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Shoot ID</TableHead>
                    <TableHead>Shoot Date</TableHead>
                    <TableHead>Topic</TableHead>
                    <TableHead>Writer</TableHead>
                    <TableHead>Video Editor</TableHead>
                    <TableHead>Video Status</TableHead>
                    <TableHead>Completed Date</TableHead>
                    <TableHead>QC</TableHead>
                    <TableHead>Delivered Date</TableHead>
                    <TableHead>Posted Date</TableHead>
                    <TableHead>Posted By</TableHead>
                    <TableHead>Link</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {paginatedStashedReels.length > 0 ? (
                    paginatedStashedReels.map((reel) => (
                      <TableRow key={reel.id}>
                        <TableCell className="font-mono text-sm">
                          {reel.id.slice(-8)}
                        </TableCell>
                        <TableCell>{formatDateValue(reel.shootDate)}</TableCell>
                        <TableCell className="font-medium">
                          {reel.topics || "Untitled Reel"}
                          <div>
                            <ClientApprovalBadge
                              status={reel.clientApprovalStatus}
                              note={reel.clientApprovalNote}
                            />
                          </div>
                          <ClientApprovalNote
                            status={reel.clientApprovalStatus}
                            note={reel.clientApprovalNote}
                          />
                        </TableCell>
                        <TableCell>
                          {reel.writersName &&
                          reel.writersName.trim().length > 0
                            ? reel.writersName
                            : "—"}
                        </TableCell>
                        <TableCell>
                          {reel.videoEditor &&
                          reel.videoEditor.trim().length > 0
                            ? reel.videoEditor
                            : "—"}
                        </TableCell>
                        <TableCell>
                          <Badge variant="secondary">
                            {formatStatusLabel(reel.videoStatus)}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          {formatDateValue(reel.completedDate)}
                        </TableCell>
                        <TableCell>
                          {reel.qc && reel.qc.trim().length > 0 ? reel.qc : "—"}
                        </TableCell>
                        <TableCell>
                          {formatDateValue(reel.deliveredDate)}
                        </TableCell>
                        <TableCell>
                          {formatDateValue(reel.postedDate)}
                        </TableCell>
                        <TableCell>
                          {reel.postedBy && reel.postedBy.trim().length > 0
                            ? reel.postedBy
                            : "—"}
                        </TableCell>
                        <TableCell>
                          {reel.link ? (
                            <a
                              href={reel.link}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-primary hover:underline"
                            >
                              View
                            </a>
                          ) : (
                            "—"
                          )}
                        </TableCell>
                      </TableRow>
                    ))
                  ) : (
                    <TableRow>
                      <TableCell
                        colSpan={12}
                        className="py-6 text-center text-muted-foreground"
                      >
                        No reels have been stashed yet.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>

            {/* Pagination for Stashed Reels */}
            {stashedReels.length > itemsPerPage && (
              <div className="flex items-center justify-between mt-4">
                <div className="text-sm text-muted-foreground">
                  Showing {(stashedReelsPage - 1) * itemsPerPage + 1} to{" "}
                  {Math.min(
                    stashedReelsPage * itemsPerPage,
                    stashedReels.length
                  )}{" "}
                  of {stashedReels.length} reels
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setStashedReelsPage((p) => Math.max(1, p - 1))
                    }
                    disabled={stashedReelsPage === 1}
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  <div className="flex items-center gap-1">
                    {Array.from(
                      { length: stashedReelsTotalPages },
                      (_, i) => i + 1
                    ).map((page) => (
                      <Button
                        key={page}
                        variant={
                          stashedReelsPage === page ? "default" : "outline"
                        }
                        size="sm"
                        onClick={() => setStashedReelsPage(page)}
                        className="w-8 h-8 p-0"
                      >
                        {page}
                      </Button>
                    ))}
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setStashedReelsPage((p) =>
                        Math.min(stashedReelsTotalPages, p + 1)
                      )
                    }
                    disabled={stashedReelsPage === stashedReelsTotalPages}
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            )}
          </div>
        </CardContent>
      </Card>
      <ClientShootDrawer
        open={shootDrawerOpen}
        shootId={selectedShootId}
        onOpenChange={handleShootDrawerChange}
      />
    </>
  );
}
