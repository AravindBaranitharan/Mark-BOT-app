"use client";

import { useSession } from "next-auth/react";
import { logger } from "@/lib/logger";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { use, useCallback, useEffect, useMemo, useState } from "react";
import { useAblyChannels } from "@/contexts/ably-provider";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Building,
  ArrowLeft,
  Edit,
  Trash2,
  Mail,
  Phone,
  MapPin,
  TrendingUp,
  DollarSign,
  Calendar,
  Video,
  Users,
  Plus,
  Camera,
  Play,
  Upload,
  CheckCircle,
  Clock,
  Eye,
  ChevronLeft,
  ChevronRight,
  Archive,
  Send,
  Sparkles,
  XCircle,
} from "lucide-react";
import { DashboardLayout } from "@/components/layout/dashboard-layout";
import { ClientDetailSkeleton } from "@/components/layout/skeletons";
import { ClientShootDrawer } from "@/components/teams/client-shoot-drawer";
import { ShootPipelineCards } from "@/components/teams/shoot-pipeline-cards";
import { CaseSheetCard } from "@/components/clients/case-sheet-card";

interface Reel {
  id: string;
  shootDate?: string;
  topics: string;
  writersName?: string;
  videoEditor?: string;
  videoStatus?: string;
  completedDate?: string;
  qc?: string;
  deliveredDate?: string;
  postedDate?: string;
  postedBy?: string;
  link?: string;
}

type NormalizedVideoStatus =
  | "not_started"
  | "in_editing"
  | "stashed"
  | "in_qc"
  | "completed"
  | "posted";

const VIDEO_STATUS_ALIAS_MAP: Record<string, NormalizedVideoStatus> = {
  not_started: "not_started",
  "not started": "not_started",
  in_editing: "in_editing",
  "in editing": "in_editing",
  editing: "in_editing",
  stashed: "stashed",
  staged: "stashed",
  in_qc: "in_qc",
  "in qc": "in_qc",
  qc: "in_qc",
  completed: "completed",
  posted: "posted",
  published: "posted",
  delivered: "posted",
};

const normalizeVideoStatus = (
  status?: string | null
): NormalizedVideoStatus | null => {
  if (!status) return null;
  const trimmed = status.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  const key = lower.replace(/\s+/g, "_");
  return (
    VIDEO_STATUS_ALIAS_MAP[key] ||
    VIDEO_STATUS_ALIAS_MAP[lower] ||
    VIDEO_STATUS_ALIAS_MAP[trimmed]
  );
};

const getReelEffectiveDate = (reel: Reel): Date | null => {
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

const formatDateValue = (value?: string | null) => {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "—";
  }
  return date.toLocaleDateString();
};

const formatStatusLabel = (status?: string | null) => {
  if (!status) return "Unknown";
  return status
    .replace(/_/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (char) => char.toUpperCase());
};

interface Shoot {
  id: string;
  date: string;
  title: string;
  location?: string;
  status: "scheduled" | "in_progress" | "completed" | "cancelled";
  type: string;
  duration?: string;
  timeSlot?: string;
  shootType?: "indoor" | "outdoor";
  teamId?: string;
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

interface Client {
  id: string;
  name: string;
  email: string;
  company?: string;
  phone?: string;
  address?: string;
  niche?: string;
  pointsOfContact?: any;
  invoiceFormat?: string;
  startDate?: string;
  isActive: boolean;
  createdAt: string;
  team?: {
    id: string;
    name: string;
  };
  shoots?: Shoot[];
  reels?: Reel[];
  totalRevenue?: number;
  pendingInvoices?: number;
  inventoryVideos?: number;
  stashedReelsCount?: number;
  postedReelsCount?: number;
  postponedShootsCount?: number;
  cancelledShootsCount?: number;
}

export default function ClientDetailsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { data: session, status } = useSession();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [client, setClient] = useState<Client | null>(null);
  const [loading, setLoading] = useState(true);
  const resolvedParams = use(params);

  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [currentPage, setCurrentPage] = useState(1);
  const [deliveredReelsPage, setDeliveredReelsPage] = useState(1);
  const [stashedReelsPage, setStashedReelsPage] = useState(1);
  const [backPath, setBackPath] = useState<string>("/clients");
  const [selectedShoot, setSelectedShoot] = useState<Shoot | null>(null);
  const [showShootDrawer, setShowShootDrawer] = useState(false);
  
  // Pipeline state
  const [pipelineShoots, setPipelineShoots] = useState<any[]>([]);
  const [pipelineTeamMembers, setPipelineTeamMembers] = useState<any[]>([]);
  const [pipelineDeadlines, setPipelineDeadlines] = useState<any[]>([]);
  const [pipelineLoading, setPipelineLoading] = useState(false);
  const [pipelineRefreshKey, setPipelineRefreshKey] = useState(0);

  const itemsPerPage = 10;

  const fetchClient = useCallback(async () => {
    try {
      setLoading(true);
      const response = await fetch(`/api/clients/${resolvedParams.id}`);
      const data = await response.json();

      if (data.success) {
        setClient(data.data);
      } else {
        const mockClient = getMockClient(resolvedParams.id);
        setClient(mockClient);
      }
    } catch (error) {
      logger.error("Failed to fetch client:", error);
      const mockClient = getMockClient(resolvedParams.id);
      setClient(mockClient);
    } finally {
      setLoading(false);
    }
  }, [resolvedParams.id]);

  // Real-time: refetch client when client is updated; refetch pipeline when shoots change
  const clientRealtimeChannels = useMemo(
    () =>
      resolvedParams.id
        ? [
            "clients:updated",
            "clients:deleted",
            "shoots:created",
            "shoots:updated",
            "shoots:deleted",
            "shoots:status-changed",
          ]
        : [],
    [resolvedParams.id],
  );
  const handleClientRealtime = useCallback(
    (data: {
      type?: string;
      clientId?: string;
      client?: { id?: string };
      shootId?: string;
      shoot?: { clientId?: string };
    }) => {
      const clientId = data?.clientId ?? data?.client?.id ?? data?.shoot?.clientId;
      if (data?.type === "deleted" && clientId === resolvedParams.id) {
        router.replace("/clients");
        return;
      }
      if (clientId === resolvedParams.id) {
        fetchClient();
      }
      // Only refetch pipeline when the shoot update is for this client (reduce unnecessary refetches)
      const shootBelongsToThisClient =
        data?.shoot?.clientId === resolvedParams.id;
      if (shootBelongsToThisClient || clientId === resolvedParams.id) {
        setPipelineRefreshKey((k) => k + 1);
      }
    },
    [resolvedParams.id, fetchClient, router],
  );
  useAblyChannels(clientRealtimeChannels, handleClientRealtime);

  // Determine back navigation path based on referrer
  useEffect(() => {
    // Check query parameter first
    const from = searchParams.get("from");
    if (from) {
      setBackPath(from);
      return;
    }

    // Check sessionStorage for stored referrer
    if (typeof window !== "undefined") {
      const storedPath = sessionStorage.getItem("client-detail-referrer");
      if (storedPath) {
        setBackPath(storedPath);
        sessionStorage.removeItem("client-detail-referrer"); // Clean up after use
        return;
      }
    }

    // Default to /clients
    setBackPath("/clients");
  }, [searchParams]);

  useEffect(() => {
    if (status === "unauthenticated") {
      router.push("/auth/login");
    }
  }, [status, router]);

  useEffect(() => {
    if (session?.user?.id) {
      fetchClient();
    }
  }, [session, fetchClient]);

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
          const progress = stages.length > 0
            ? Math.round((stages.filter((s: any) => s.status === "completed").length / 7) * 100)
            : 0;
          
          const effectiveStatus = shoot.status || "scheduled";
          const isFullyCompleted = progress === 100 && effectiveStatus === "completed";
          
          return (
            !isFullyCompleted &&
            progress < 100 &&
            effectiveStatus !== "cancelled" &&
            effectiveStatus !== "missed"
          );
        });
        
        setPipelineShoots(activeShoots.map((shoot: any) => ({
          id: shoot.id,
          title: shoot.title || "Untitled Shoot",
          date: shoot.date,
          status: shoot.status,
          client: {
            id: shoot.client?.id || client.id,
            name: shoot.client?.name || client.name,
            requiresTopicsApproval: shoot.client?.requiresTopicsApproval ?? false,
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
            assignedTo: stage.assignedTo ? {
              id: stage.assignedTo.id,
              name: stage.assignedTo.name || "",
              email: stage.assignedTo.email || "",
            } : undefined,
          })),
          shootStages: shoot.shootStages?.map((stage: any) => ({
            id: stage.id,
            stage: stage.stage,
            status: stage.status || "not_started",
            dueDate: stage.dueDate,
            completedAt: stage.completedAt,
            notes: stage.notes,
            blockers: stage.blockers || [],
            assignedTo: stage.assignedTo ? {
              id: stage.assignedTo.id,
              name: stage.assignedTo.name || "",
              email: stage.assignedTo.email || "",
            } : undefined,
          })),
        })));
        
        // Get unique team IDs from shoots
        const teamIds = [...new Set(activeShoots.map((s: any) => s.teamId).filter(Boolean))];
        
        // Fetch team members from all teams
        const allTeamMembers: any[] = [];
        for (const teamId of teamIds) {
          try {
            const teamResponse = await fetch(`/api/teams/${teamId}`);
            const teamJson = await teamResponse.json();
            const members = teamJson.data?.members || [];
            allTeamMembers.push(...members.map((m: any) => {
              const user = m.user || m;
              return {
                id: user.id,
                name: user.name || user.email?.split("@")[0] || "Unknown",
                email: user.email || "",
              };
            }).filter((m: any) => m.id && m.email));
          } catch (error) {
            logger.error(`Failed to fetch team ${teamId} members:`, error);
          }
        }
        
        // Remove duplicates
        const uniqueMembers = Array.from(
          new Map(allTeamMembers.map(m => [m.id, m])).values()
        );
        setPipelineTeamMembers(uniqueMembers);
        
        // Fetch deadlines for this client's shoots
        const shootIds = activeShoots.map((s: any) => s.id).join(",");
        if (shootIds) {
          const deadlinesResponse = await fetch(`/api/deadlines?shootIds=${shootIds}`);
          const deadlinesJson = await deadlinesResponse.json();
          setPipelineDeadlines((deadlinesJson.data || []).map((deadline: any) => ({
            id: deadline.id,
            title: deadline.title,
            type: deadline.type,
            dueDate: deadline.dueDate,
            shootId: deadline.shootId,
            status: deadline.priority,
            metadata: deadline.metadata,
            shoot: deadline.shoot,
          })));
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
    // pipelineRefreshKey: bump from Ably to refetch when shoots/client change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client?.id, pipelineRefreshKey]);

  const deliveredReelsList = useMemo(() => {
    const reels = client?.reels ?? [];

    const getComparableTime = (reel: (typeof reels)[number]) => {
      const posted = reel.postedDate ? new Date(reel.postedDate).getTime() : 0;
      const delivered = reel.deliveredDate
        ? new Date(reel.deliveredDate).getTime()
        : 0;
      const completed = reel.completedDate
        ? new Date(reel.completedDate).getTime()
        : 0;
      return Math.max(posted, delivered, completed);
    };

    return reels
      .filter((reel) => normalizeVideoStatus(reel.videoStatus) === "posted")
      .sort((a, b) => getComparableTime(b) - getComparableTime(a));
  }, [client?.reels]);

  const stashedReels = useMemo(() => {
    const reels = client?.reels ?? [];

    return [...reels]
      .filter((reel) => normalizeVideoStatus(reel.videoStatus) === "stashed")
      .sort(
        (a, b) =>
          new Date(b.shootDate || b.deliveredDate || "").getTime() -
          new Date(a.shootDate || a.deliveredDate || "").getTime()
      );
  }, [client?.reels]);

  // Calculate stats
  const monthReels = useMemo(() => {
    if (!client) return [];
    return deliveredReelsList.filter((reel) => {
      const effectiveDate = getReelEffectiveDate(reel) ?? new Date();
      return (
        effectiveDate.getMonth() === currentMonth.getMonth() &&
        effectiveDate.getFullYear() === currentMonth.getFullYear()
      );
    });
  }, [deliveredReelsList, currentMonth, client]);

  const currentMonthReels = monthReels.length;
  const deliveredReels = deliveredReelsList.length;

  // Pagination for delivered reels
  const deliveredReelsTotalPages = Math.ceil(monthReels.length / itemsPerPage);
  const paginatedDeliveredReels = useMemo(() => {
    const startIndex = (deliveredReelsPage - 1) * itemsPerPage;
    const endIndex = startIndex + itemsPerPage;
    return monthReels.slice(startIndex, endIndex);
  }, [monthReels, deliveredReelsPage, itemsPerPage]);

  // Pagination for stashed reels
  const stashedReelsTotalPages = Math.ceil(stashedReels.length / itemsPerPage);
  const paginatedStashedReels = useMemo(() => {
    const startIndex = (stashedReelsPage - 1) * itemsPerPage;
    const endIndex = startIndex + itemsPerPage;
    return stashedReels.slice(startIndex, endIndex);
  }, [stashedReels, stashedReelsPage, itemsPerPage]);

  // Reset pagination when data changes
  useEffect(() => {
    setDeliveredReelsPage(1);
  }, [currentMonth, monthReels.length]);

  useEffect(() => {
    setStashedReelsPage(1);
  }, [stashedReels.length]);

  // Don't return null - show loading state instead to prevent layout refresh
  if (!session) {
    return null;
  }
  
  // Always render DashboardLayout to prevent sidebar refresh
  // Show loading skeleton inside DashboardLayout as children, not as a separate return

  const userRole = session.user?.role || "TEAM_MEMBER";
  const canEditClient = ["DIRECTOR", "PROJECT_MANAGER"].includes(userRole);
  const canDeleteClient = userRole === "DIRECTOR";

  // Get upcoming shoots (next 30 days)
  const upcomingShoots =
    client?.shoots
      ?.filter((shoot) => {
        const shootDate = new Date(shoot.date);
        const today = new Date();
        const thirtyDaysFromNow = new Date(
          today.getTime() + 30 * 24 * 60 * 60 * 1000
        );
        return (
          shootDate >= today &&
          shootDate <= thirtyDaysFromNow &&
          shoot.status === "scheduled"
        );
      })
      .sort(
        (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
      ) || [];

  // Paginate shoots
  const totalShoots = client?.shoots?.length || 0;
  const totalPages = Math.ceil(totalShoots / itemsPerPage);
  const paginatedShoots =
    client?.shoots?.slice(
      (currentPage - 1) * itemsPerPage,
      currentPage * itemsPerPage
    ) || [];

  const handleEditClient = () => {
    if (!client) return;
    router.push(`/clients/${client.id}/edit`);
  };

  const handleDeleteClient = async () => {
    if (!client) return;
    if (confirm(`Are you sure you want to delete "${client.name}"?`)) {
      try {
        const response = await fetch(`/api/clients/${client.id}`, {
          method: "DELETE",
        });

        if (response.ok) {
          // Navigate back to where we came from
          router.push(backPath);
        }
      } catch (error) {
        logger.error("Failed to delete client:", error);
      }
    }
  };

  const navigateMonth = (direction: "prev" | "next") => {
    const newMonth = new Date(currentMonth);
    if (direction === "prev") {
      newMonth.setMonth(newMonth.getMonth() - 1);
    } else {
      newMonth.setMonth(newMonth.getMonth() + 1);
    }
    setCurrentMonth(newMonth);
  };

  // Don't pass loading to DashboardLayout to prevent sidebar refresh
  // The page handles its own loading state internally
  // Always render DashboardLayout to keep sidebar stable
  return (
    <DashboardLayout loading={false} skeleton={<ClientDetailSkeleton />}>
      {!client ? (
        <ClientDetailSkeleton />
      ) : (
        <div className="space-y-8">
        {/* Header */}
        <div className="mb-6 sm:mb-8">
          <div className="flex items-center space-x-2 sm:space-x-4 mb-4">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => router.push(backPath)}
              className="text-xs sm:text-sm"
            >
              <ArrowLeft className="h-3 w-3 sm:h-4 sm:w-4 mr-1 sm:mr-2" />
              {backPath.startsWith("/teams/")
                ? "Back to Team"
                : "Back to Clients"}
            </Button>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-center space-x-3 sm:space-x-4">
              <div className="bg-blue-100 rounded-full p-3 sm:p-4 flex-shrink-0">
                <Building className="h-6 w-6 sm:h-8 sm:w-8 text-blue-600" />
              </div>
              <div className="min-w-0 flex-1">
                <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-gray-900 dark:text-white flex items-center space-x-2 flex-wrap">
                  <span className="truncate">{client.name}</span>
                  <Badge
                    variant={client.isActive ? "default" : "secondary"}
                    className={
                      client.isActive ? "bg-green-100 text-green-800 text-xs sm:text-sm" : "text-xs sm:text-sm"
                    }
                  >
                    {client.isActive ? "Active" : "Inactive"}
                  </Badge>
                </h1>
                {client.company && (
                  <p className="text-sm sm:text-base text-gray-600 dark:text-gray-300 mt-1 truncate">
                    {client.company}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center space-x-2 flex-shrink-0">
              <Link href={`/clients/${client.id}/voice-profile`}>
                <Button variant="outline" className="text-xs sm:text-sm">
                  <Sparkles className="h-3 w-3 sm:h-4 sm:w-4 mr-1 sm:mr-2" />
                  Voice Profile
                </Button>
              </Link>
              {canEditClient && (
                <Button variant="outline" onClick={handleEditClient} className="text-xs sm:text-sm">
                  <Edit className="h-3 w-3 sm:h-4 sm:w-4 mr-1 sm:mr-2" />
                  Edit Client
                </Button>
              )}
              {canDeleteClient && (
                <Button variant="destructive" onClick={handleDeleteClient} className="text-xs sm:text-sm">
                  <Trash2 className="h-3 w-3 sm:h-4 sm:w-4 mr-1 sm:mr-2" />
                  Delete Client
                </Button>
              )}
            </div>
          </div>
        </div>

        {/* Client Stats */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6 mb-6 sm:mb-8">
          {/* Stashed Reels */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-xs sm:text-sm font-medium">
                Stashed Reels
              </CardTitle>
              <Archive className="h-3 w-3 sm:h-4 sm:w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-xl sm:text-2xl lg:text-3xl font-bold">
                {client.inventoryVideos ?? 0}
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                Currently in inventory
              </p>
            </CardContent>
          </Card>

          {/* Posted Reels */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-xs sm:text-sm font-medium">
                Posted Reels
              </CardTitle>
              <Send className="h-3 w-3 sm:h-4 sm:w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-xl sm:text-2xl lg:text-3xl font-bold">{deliveredReels}</div>
              <p className="text-xs text-muted-foreground mt-1">All posted reels</p>
            </CardContent>
          </Card>

          {/* Cancelled Shoots */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-xs sm:text-sm font-medium">
                Cancelled Shoots
              </CardTitle>
              <XCircle className="h-3 w-3 sm:h-4 sm:w-4 text-red-600" />
            </CardHeader>
            <CardContent>
              <div className="text-xl sm:text-2xl lg:text-3xl font-bold text-red-600">
                {client.cancelledShootsCount ?? 0}
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                Total cancelled shoots
              </p>
            </CardContent>
          </Card>

          {/* Total Revenue */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-xs sm:text-sm font-medium">
                Total Revenue
              </CardTitle>
              <DollarSign className="h-3 w-3 sm:h-4 sm:w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-xl sm:text-2xl lg:text-3xl font-bold">
                ₹{((client.totalRevenue || 0) / 1000).toFixed(0)}k
              </div>
              <p className="text-xs text-muted-foreground mt-1">All time</p>
            </CardContent>
          </Card>
        </div>

        {/* Postponed Shoots (if any) */}
        {client.postponedShootsCount ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">
                  Postponed Shoots
                </CardTitle>
                <Clock className="h-4 w-4 text-yellow-600" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold text-yellow-600">
                  {client.postponedShootsCount}
                </div>
                <p className="text-xs text-muted-foreground">
                  Total postponed shoots
                </p>
              </CardContent>
            </Card>
          </div>
        ) : null}

        {/* Client Details */}
        <Card className="mb-8">
          <CardHeader>
            <CardTitle>Client Details</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-4">
                <div className="flex items-center space-x-2 text-sm">
                  <Mail className="h-4 w-4 text-muted-foreground" />
                  <span className="text-muted-foreground">{client.email}</span>
                </div>
                {client.phone && (
                  <div className="flex items-center space-x-2 text-sm">
                    <Phone className="h-4 w-4 text-muted-foreground" />
                    <span className="text-muted-foreground">
                      {client.phone}
                    </span>
                  </div>
                )}
                {client.address && (
                  <div className="flex items-center space-x-2 text-sm">
                    <MapPin className="h-4 w-4 text-muted-foreground" />
                    <span className="text-muted-foreground">
                      {client.address}
                    </span>
                  </div>
                )}
              </div>
              <div className="space-y-4">
                {client.niche && (
                  <div className="text-sm">
                    <span className="font-medium">Niche: </span>
                    <span className="text-muted-foreground">
                      {client.niche}
                    </span>
                  </div>
                )}
                {client.invoiceFormat && (
                  <div className="text-sm">
                    <span className="font-medium">Invoice Format: </span>
                    <span className="text-muted-foreground">
                      {client.invoiceFormat}
                    </span>
                  </div>
                )}
                {client.startDate && (
                  <div className="text-sm">
                    <span className="font-medium">Start Date: </span>
                    <span className="text-muted-foreground">
                      {new Date(client.startDate).toLocaleDateString()}
                    </span>
                  </div>
                )}
                {client.team && (
                  <div className="flex items-center space-x-2 text-sm">
                    <Users className="h-4 w-4 text-muted-foreground" />
                    <span className="text-muted-foreground">
                      {client.team.name}
                    </span>
                  </div>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Sales Case Sheet */}
        <CaseSheetCard clientId={client.id} canEdit={canEditClient} />

        {/* Upcoming Shoot Dates */}
        <Card className="mb-8">
          <CardHeader>
            <CardTitle className="flex items-center space-x-2">
              <Calendar className="h-5 w-5" />
              <span>Upcoming Shoot Dates</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {upcomingShoots.length > 0 ? (
              <div className="space-y-3">
                {upcomingShoots.map((shoot) => (
                  <div
                    key={shoot.id}
                    className="flex items-center justify-between p-3 border rounded-lg"
                  >
                    <div>
                      <h4 className="font-medium">{shoot.title}</h4>
                      <p className="text-sm text-muted-foreground">
                        {new Date(shoot.date).toLocaleDateString()} at{" "}
                        {shoot.location || "TBD"}
                      </p>
                    </div>
                    {(() => {
                      const getEffectiveStatus = (shoot: Shoot): string => {
                        // If shoot is already completed, cancelled, or postponed, return that status
                        if (
                          shoot.status &&
                          ["completed", "cancelled", "postponed"].includes(
                            shoot.status.toLowerCase()
                          )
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
                        if (
                          shootDate < today &&
                          (shoot.status?.toLowerCase() === "scheduled" ||
                            !shoot.status)
                        ) {
                          return "missed";
                        }

                        // Otherwise return the original status or default to scheduled
                        return shoot.status || "scheduled";
                      };

                      const effectiveStatus = getEffectiveStatus(shoot);
                      const getStatusColor = (status: string) => {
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

                      return (
                        <Badge
                          variant="secondary"
                          className={getStatusColor(effectiveStatus)}
                        >
                          {effectiveStatus}
                        </Badge>
                      );
                    })()}
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-8 text-muted-foreground">
                <Calendar className="h-8 w-8 mx-auto mb-2 opacity-50" />
                <p className="text-sm">No upcoming shoots</p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Shoot Pipeline Cards */}
        {client?.team?.id && (
          <Card className="mb-8">
            <CardContent className="pt-6">
              {pipelineLoading ? (
                <div className="text-center py-12">
                  <p className="text-gray-500">Loading pipeline data...</p>
                </div>
              ) : (
                <ShootPipelineCards
                  shoots={pipelineShoots}
                  teamMembers={pipelineTeamMembers}
                  deadlines={pipelineDeadlines}
                  teamId={client.team.id}
                  clientId={client.id}
                  onStagesUpdated={async () => {
                    // Refresh client data
                    await fetchClient();
                  }}
                  canPerformActions={canEditClient}
                  showArchived={false}
                />
              )}
            </CardContent>
          </Card>
        )}

        {/* All Shoots Table */}
        <Card className="mb-8">
          <CardHeader>
            <CardTitle className="flex items-center space-x-2">
              <Camera className="h-5 w-5" />
              <span>All Shoots</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Shoot ID</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Time</TableHead>
                  <TableHead>Title</TableHead>
                  <TableHead>Location</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paginatedShoots.map((shoot) => (
                  <TableRow
                    key={shoot.id}
                    className="cursor-pointer hover:bg-gray-50"
                    onClick={() => {
                      setSelectedShoot(shoot);
                      setShowShootDrawer(true);
                    }}
                  >
                    <TableCell className="font-mono text-sm">
                      {shoot.id.slice(-8)}
                    </TableCell>
                    <TableCell>
                      {new Date(shoot.date).toLocaleDateString()}
                    </TableCell>
                    <TableCell>
                      {(() => {
                        if (shoot.duration === "full") {
                          return "Full Day";
                        } else if (
                          shoot.duration === "half" &&
                          shoot.timeSlot
                        ) {
                          return shoot.timeSlot === "forenoon"
                            ? "Forenoon"
                            : "Afternoon";
                        }
                        return "N/A";
                      })()}
                    </TableCell>
                    <TableCell className="font-medium">{shoot.title}</TableCell>
                    <TableCell>{shoot.location || "TBD"}</TableCell>
                    <TableCell>
                      {(() => {
                        const getEffectiveStatus = (shoot: Shoot): string => {
                          // If shoot is already completed, cancelled, or postponed, return that status
                          if (
                            shoot.status &&
                            ["completed", "cancelled", "postponed"].includes(
                              shoot.status.toLowerCase()
                            )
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
                          if (
                            shootDate < today &&
                            (shoot.status?.toLowerCase() === "scheduled" ||
                              !shoot.status)
                          ) {
                            return "missed";
                          }

                          // Otherwise return the original status or default to scheduled
                          return shoot.status || "scheduled";
                        };

                        const effectiveStatus = getEffectiveStatus(shoot);
                        const getStatusColor = (status: string) => {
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

                        return (
                          <Badge
                            variant="secondary"
                            className={getStatusColor(effectiveStatus)}
                          >
                            {effectiveStatus}
                          </Badge>
                        );
                      })()}
                    </TableCell>
                    <TableCell>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedShoot(shoot);
                          setShowShootDrawer(true);
                        }}
                      >
                        View Reels
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="flex items-center justify-between mt-4">
                <div className="text-sm text-muted-foreground">
                  Showing {(currentPage - 1) * itemsPerPage + 1} to{" "}
                  {Math.min(currentPage * itemsPerPage, totalShoots)} of{" "}
                  {totalShoots} shoots
                </div>
                <div className="flex items-center space-x-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setCurrentPage((prev) => Math.max(prev - 1, 1))
                    }
                    disabled={currentPage === 1}
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  <span className="text-sm">
                    Page {currentPage} of {totalPages}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setCurrentPage((prev) => Math.min(prev + 1, totalPages))
                    }
                    disabled={currentPage === totalPages}
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Delivered Reels Section */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center space-x-2">
                <Play className="h-5 w-5" />
                <span>Delivered Reels</span>
              </CardTitle>
            </div>
          </CardHeader>
          <CardContent>
            <div className="flex items-center justify-end mb-6">
              <div className="flex items-center space-x-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => navigateMonth("prev")}
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <span className="text-sm font-medium min-w-[120px] text-center">
                  {currentMonth.toLocaleDateString("en-US", {
                    month: "long",
                    year: "numeric",
                  })}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => navigateMonth("next")}
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>

            <div className="space-y-4">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Shoot ID</TableHead>
                    <TableHead>Shoot Date</TableHead>
                    <TableHead>Topics</TableHead>
                    <TableHead>Writer</TableHead>
                    <TableHead>Video Editor</TableHead>
                    <TableHead>Video Status</TableHead>
                    <TableHead>Posted Date</TableHead>
                    <TableHead>Posted By</TableHead>
                    <TableHead>Completed Date</TableHead>
                    <TableHead>QC</TableHead>
                    <TableHead>Delivered Date</TableHead>
                    <TableHead>Link</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {monthReels.length === 0 ? (
                    <TableRow>
                      <TableCell
                        colSpan={12}
                        className="py-6 text-center text-muted-foreground"
                      >
                        No reels have been delivered for this month.
                      </TableCell>
                    </TableRow>
                  ) : (
                    paginatedDeliveredReels.map((reel) => (
                      <TableRow key={reel.id}>
                        <TableCell className="font-mono text-sm">
                          {reel.id.slice(-8)}
                        </TableCell>
                        <TableCell>{formatDateValue(reel.shootDate)}</TableCell>
                        <TableCell className="font-medium">
                          {reel.topics || "Untitled Reel"}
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
                          {formatDateValue(reel.postedDate)}
                        </TableCell>
                        <TableCell>
                          {reel.postedBy && reel.postedBy.trim().length > 0
                            ? reel.postedBy
                            : "—"}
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
                  )}
                </TableBody>
              </Table>

              {/* Pagination for Delivered Reels */}
              {monthReels.length > 0 && deliveredReelsTotalPages > 1 && (
                <div className="flex items-center justify-between mt-4 pt-4 border-t">
                  <div className="text-sm text-muted-foreground">
                    Showing {(deliveredReelsPage - 1) * itemsPerPage + 1} to{" "}
                    {Math.min(
                      deliveredReelsPage * itemsPerPage,
                      monthReels.length
                    )}{" "}
                    of {monthReels.length} reels
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setDeliveredReelsPage((prev) => Math.max(prev - 1, 1))
                      }
                      disabled={deliveredReelsPage === 1}
                    >
                      <ChevronLeft className="h-4 w-4" />
                      Previous
                    </Button>
                    <span className="text-sm text-muted-foreground">
                      Page {deliveredReelsPage} of {deliveredReelsTotalPages}
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setDeliveredReelsPage((prev) =>
                          Math.min(prev + 1, deliveredReelsTotalPages)
                        )
                      }
                      disabled={deliveredReelsPage === deliveredReelsTotalPages}
                    >
                      Next
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Stashed Reels Table */}
        <Card className="mb-0">
          <CardHeader>
            <CardTitle className="flex items-center space-x-2">
              <Archive className="h-5 w-5" />
              <span>Stashed Reels</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Shoot ID</TableHead>
                  <TableHead>Shoot Date</TableHead>
                  <TableHead>Topics</TableHead>
                  <TableHead>Writer</TableHead>
                  <TableHead>Video Editor</TableHead>
                  <TableHead>Video Status</TableHead>
                  <TableHead>Posted Date</TableHead>
                  <TableHead>Posted By</TableHead>
                  <TableHead>Completed Date</TableHead>
                  <TableHead>QC</TableHead>
                  <TableHead>Delivered Date</TableHead>
                  <TableHead>Link</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {stashedReels.length > 0 ? (
                  paginatedStashedReels.map((reel) => (
                    <TableRow key={reel.id}>
                      <TableCell className="font-mono text-sm">
                        {reel.id.slice(-8)}
                      </TableCell>
                      <TableCell>{formatDateValue(reel.shootDate)}</TableCell>
                      <TableCell className="font-medium">
                        {reel.topics || "Untitled Reel"}
                      </TableCell>
                      <TableCell>
                        {reel.writersName && reel.writersName.trim().length > 0
                          ? reel.writersName
                          : "—"}
                      </TableCell>
                      <TableCell>
                        {reel.videoEditor && reel.videoEditor.trim().length > 0
                          ? reel.videoEditor
                          : "—"}
                      </TableCell>
                      <TableCell>
                        <Badge variant="secondary">
                          {formatStatusLabel(reel.videoStatus)}
                        </Badge>
                      </TableCell>
                      <TableCell>{formatDateValue(reel.postedDate)}</TableCell>
                      <TableCell>
                        {reel.postedBy && reel.postedBy.trim().length > 0
                          ? reel.postedBy
                          : "—"}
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

            {/* Pagination for Stashed Reels */}
            {stashedReels.length > 0 && stashedReelsTotalPages > 1 && (
              <div className="flex items-center justify-between mt-4 pt-4 border-t">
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
                      setStashedReelsPage((prev) => Math.max(prev - 1, 1))
                    }
                    disabled={stashedReelsPage === 1}
                  >
                    <ChevronLeft className="h-4 w-4" />
                    Previous
                  </Button>
                  <span className="text-sm text-muted-foreground">
                    Page {stashedReelsPage} of {stashedReelsTotalPages}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setStashedReelsPage((prev) =>
                        Math.min(prev + 1, stashedReelsTotalPages)
                      )
                    }
                    disabled={stashedReelsPage === stashedReelsTotalPages}
                  >
                    Next
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

      {/* Shoot Details Drawer */}
      {selectedShoot && (
        <ClientShootDrawer
          open={showShootDrawer}
          shootId={selectedShoot.id}
          onOpenChange={(open) => {
            setShowShootDrawer(open);
            if (!open) {
              setSelectedShoot(null);
            }
          }}
        />
      )}
      </div>
      )}
    </DashboardLayout>
  );
}

// Mock data based on CSV structure
function getMockClient(id: string): Client {
  return {
    id,
    name: "Dr. Karthik",
    email: "dr.karthik@example.com",
    company: "Medical Practice",
    phone: "+91-98765-43210",
    address: "123 Medical Street, Mumbai, India",
    niche: "Medical Education",
    invoiceFormat: "1-month",
    startDate: "2024-09-01",
    isActive: true,
    createdAt: "2024-09-01T00:00:00Z",
    team: { id: "1", name: "Content Creation Team" },
    shoots: [
      {
        id: "shoot-1",
        date: "2024-09-19T00:00:00Z",
        title: "September 19 Shoot",
        location: "Studio A",
        status: "completed",
        type: "medical",
        reels: [
          {
            id: "reel-1",
            shootDate: "2024-09-19T00:00:00Z",
            topics: "Content - 1 Penis Size - 1306",
            writersName: "Senthil",
            videoEditor: "Pown",
            videoStatus: "Posted",
            completedDate: "2024-09-20T00:00:00Z",
            qc: "Senthil",
            deliveredDate: "2024-09-23T00:00:00Z",
            postedDate: "2024-09-25T00:00:00Z",
            link: "https://www.instagram.com/reel/DPBpmK7kv0I/?utm_source=ig_web_copy_link&igsh=MzRlODBiNWFlZA==",
          },
        ],
      },
      {
        id: "shoot-2",
        date: "2024-10-09T00:00:00Z",
        title: "October 9 Shoot",
        location: "Studio B",
        status: "completed",
        type: "medical",
        reels: [
          {
            id: "reel-2",
            shootDate: "2024-10-09T00:00:00Z",
            topics: "Content - 1 food rating for healthy sperm - 1865",
            writersName: "Dev",
            videoEditor: "Sivakumar",
            videoStatus: "Posted",
            completedDate: "2024-10-15T00:00:00Z",
            qc: "Dev",
            deliveredDate: "2024-10-15T00:00:00Z",
            postedDate: "2024-10-15T00:00:00Z",
            link: "https://www.instagram.com/reel/DP1J-Weki7D/?utm_source=ig_web_copy_link&igsh=MzRlODBiNWFlZA==",
          },
        ],
      },
    ],
    reels: [
      {
        id: "reel-1",
        shootDate: "2024-09-19T00:00:00Z",
        topics: "Content - 1 Penis Size - 1306",
        writersName: "Senthil",
        videoEditor: "Pown",
        videoStatus: "Posted",
        completedDate: "2024-09-20T00:00:00Z",
        qc: "Senthil",
        deliveredDate: "2024-09-23T00:00:00Z",
        postedDate: "2024-09-25T00:00:00Z",
        link: "https://www.instagram.com/reel/DPBpmK7kv0I/?utm_source=ig_web_copy_link&igsh=MzRlODBiNWFlZA==",
      },
      {
        id: "reel-2",
        shootDate: "2024-09-19T00:00:00Z",
        topics: "Content - 2 Orgasm - 1308",
        writersName: "Senthil",
        videoEditor: "Pown",
        videoStatus: "Posted",
        completedDate: "2024-09-23T00:00:00Z",
        qc: "Dev",
        deliveredDate: "2024-09-23T00:00:00Z",
        postedDate: "2024-09-27T00:00:00Z",
        link: "https://www.instagram.com/reel/DPG0FPeki5m/?utm_source=ig_web_copy_link&igsh=MzRlODBiNWFlZA==",
      },
      {
        id: "reel-3",
        shootDate: "2024-09-19T00:00:00Z",
        topics: "Content - 3 How to improve erection - 1304",
        writersName: "Dev",
        videoEditor: "Pown",
        videoStatus: "Posted",
        completedDate: "2024-09-24T00:00:00Z",
        qc: "Dev",
        deliveredDate: "2024-09-24T00:00:00Z",
        postedDate: "2024-09-29T00:00:00Z",
        link: "https://www.instagram.com/reel/DPL7gldElE4/?utm_source=ig_web_copy_link&igsh=MzRlODBiNWFlZA==",
      },
      {
        id: "reel-4",
        shootDate: "2024-10-09T00:00:00Z",
        topics: "Content - 1 food rating for healthy sperm - 1865",
        writersName: "Dev",
        videoEditor: "Sivakumar",
        videoStatus: "Posted",
        completedDate: "2024-10-15T00:00:00Z",
        qc: "Dev",
        deliveredDate: "2024-10-15T00:00:00Z",
        postedDate: "2024-10-15T00:00:00Z",
        link: "https://www.instagram.com/reel/DP1J-Weki7D/?utm_source=ig_web_copy_link&igsh=MzRlODBiNWFlZA==",
      },
    ],
    totalRevenue: 150000,
    pendingInvoices: 1,
    inventoryVideos: 10,
    stashedReelsCount: 5,
    postedReelsCount: 10,
  };
}
