"use client";

import { useSession } from "next-auth/react";
import { logger } from "@/lib/logger";
import { useRouter, useParams, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState, useMemo } from "react";
import { DashboardLayout } from "@/components/layout/dashboard-layout";
import { ArchivedPipelineSkeleton } from "@/components/layout/skeletons";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Camera,
  Archive,
  Filter,
  Lightbulb,
  MessageCircleQuestion,
  PenLine,
  FileText,
  Clapperboard,
  Scissors,
  Send,
  CheckCircle,
  RefreshCw,
  Ban,
  Clock,
} from "lucide-react";
import { format } from "date-fns";
import { ShootPipelineCards } from "@/components/teams/shoot-pipeline-cards";

interface ShootStage {
  id: string;
  stage: string;
  status: "not_started" | "in_progress" | "completed" | "blocked";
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
  clientId?: string;
  teamId?: string;
  stages?: ShootStage[];
  shootStages?: ShootStage[];
}

interface ApiShootStage {
  id?: string;
  stage?: string;
  status?: string | null;
  dueDate?: string | Date | null;
  completedAt?: string | Date | null;
  notes?: string | null;
  blockers?: string[] | null;
  assignedTo?: {
    id?: string | null;
    name?: string | null;
    email: string;
  } | null;
}

interface ApiShoot {
  id: string;
  title?: string | null;
  date: string;
  status?: string | null;
  teamId?: string | null;
  clientId?: string | null;
  client?: {
    id?: string | null;
    name?: string | null;
    requiresTopicsApproval?: boolean | null;
  } | null;
  team?: {
    name?: string | null;
    color?: string | null;
  } | null;
  shootStages?: ApiShootStage[] | null;
}

interface ApiDeadline {
  id: string;
  title: string;
  description?: string | null;
  dueDate?: string | Date | null;
  type?: string | null;
  priority?: string | null;
  shootId?: string | null;
  clientId?: string | null;
  metadata?: {
    shootId?: string | null;
  } | null;
  shoot?: {
    id?: string | null;
    title?: string | null;
    client?: { name?: string | null } | null;
  } | null;
  client?: { name?: string | null } | null;
}

interface ApiTeamMember {
  user?: {
    id?: string;
    name?: string | null;
    email?: string | null;
  } | null;
  id?: string;
  name?: string | null;
  email?: string | null;
}

interface TeamMember {
  id: string;
  name: string;
  email: string;
}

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

const normalizeDeadlineType = (deadline: ApiDeadline | undefined) => {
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

const getDeadlineShootId = (deadline: ApiDeadline) => {
  return (
    deadline.shootId ?? deadline.shoot?.id ?? deadline.metadata?.shootId ?? ""
  );
};

const getDeadlineTime = (deadline: ApiDeadline) => {
  const value = deadline.dueDate;
  if (!value) return Number.POSITIVE_INFINITY;
  const date = typeof value === "string" ? new Date(value) : value;
  return date.getTime();
};

const toIsoString = (value?: string | Date | null) => {
  if (!value) return undefined;
  if (typeof value === "string") return value;
  return value.toISOString();
};

export default function ArchivedShootsPage() {
  const { data: session } = useSession();
  const router = useRouter();
  const params = useParams();
  const searchParams = useSearchParams();
  const teamId = params.id as string;
  const clientIdFromQuery = searchParams.get("clientId");

  const [shoots, setShoots] = useState<Shoot[]>([]);
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([]);
  const [deadlines, setDeadlines] = useState<ApiDeadline[]>([]);
  const [loading, setLoading] = useState(true);
  const [clients, setClients] = useState<Array<{ id: string; name: string }>>(
    []
  );
  const [selectedClientId, setSelectedClientId] = useState<string | null>(
    clientIdFromQuery
  );

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);

      // Fetch clients for this team
      const clientsResponse = await fetch(`/api/clients?teamId=${teamId}`);
      const clientsJson = (await clientsResponse.json()) as {
        data?: Array<{ id: string; name: string }>;
      };
      setClients(clientsJson.data || []);

      const shootsResponse = await fetch(`/api/shoots?teamId=${teamId}`);
      const shootsJson = (await shootsResponse.json()) as {
        data?: ApiShoot[];
      };
      const allShoots = shootsJson.data ?? [];
      const teamShoots = allShoots.filter((shoot) => shoot.teamId === teamId);

      const shootsWithStages: Shoot[] = teamShoots.map((shoot) => {
        const stages: ShootStage[] = (shoot.shootStages ?? [])
          .filter((stage): stage is ApiShootStage => Boolean(stage?.stage))
          .map((stage) => {
            const assigned = stage.assignedTo;
            const assignedTo =
              assigned && assigned.id && assigned.email
                ? {
                    id: assigned.id,
                    name:
                      assigned.name ??
                      assigned.email.split("@")[0] ??
                      "Unknown",
                    email: assigned.email,
                  }
                : undefined;

            return {
              id: stage.id || `${shoot.id}-${stage.stage}`,
              stage: stage.stage || "custom_stage",
              status: (stage.status || "not_started") as
                | "not_started"
                | "in_progress"
                | "completed"
                | "blocked",
              dueDate: toIsoString(stage.dueDate),
              completedAt: toIsoString(stage.completedAt),
              notes: stage.notes || undefined,
              blockers: Array.isArray(stage.blockers) ? stage.blockers : [],
              assignedTo,
            };
          });

        return {
          id: shoot.id,
          title: shoot.title ?? "Untitled Shoot",
          date: shoot.date,
          status: shoot.status as Shoot["status"],
          client: {
            id: shoot.client?.id ?? shoot.clientId ?? "",
            name: shoot.client?.name ?? "Unknown Client",
            requiresTopicsApproval:
              shoot.client?.requiresTopicsApproval ?? true,
          },
          team: {
            name: shoot.team?.name ?? "Unknown Team",
            color: shoot.team?.color ?? "#3b82f6",
          },
          clientId: shoot.clientId ?? undefined,
          teamId: shoot.teamId ?? undefined,
          stages,
        };
      });

      const teamResponse = await fetch(`/api/teams/${teamId}`);
      const teamJson = (await teamResponse.json()) as {
        data?: { members?: ApiTeamMember[] };
      };
      const rawMembers = teamJson.data?.members ?? [];
      const members = rawMembers
        .map((member): TeamMember | null => {
          const user = member.user ?? member;
          if (!user?.id || !user.email) return null;
          return {
            id: user.id,
            name: user.name ?? user.email.split("@")[0] ?? "Unknown",
            email: user.email,
          };
        })
        .filter((member): member is TeamMember => member !== null);

      const deadlinesResponse = await fetch(`/api/deadlines?teamId=${teamId}`);
      const deadlinesJson = (await deadlinesResponse.json()) as {
        data?: ApiDeadline[];
      };

      setShoots(shootsWithStages);
      setTeamMembers(members);
      setDeadlines(deadlinesJson.data ?? []);
    } catch (error) {
      logger.error("Failed to fetch archived shoots:", error);
    } finally {
      setLoading(false);
    }
  }, [teamId]);

  useEffect(() => {
    if (session?.user?.id && teamId) {
      fetchData();
    }
  }, [session?.user?.id, teamId, fetchData]);

  // Update selected client when query param changes
  useEffect(() => {
    setSelectedClientId(clientIdFromQuery);
  }, [clientIdFromQuery]);

  const createPipelineStages = (shoot: Shoot): ShootStage[] => {
    const stages: ShootStage[] = [];
    const stagesToCreate = [...STAGE_ORDER];

    if (!shoot.client.requiresTopicsApproval) {
      const topicsApprovalIndex = stagesToCreate.indexOf(
        "client_approval_topics"
      );
      if (topicsApprovalIndex > -1) {
        stagesToCreate.splice(topicsApprovalIndex, 1);
      }
    }

    stagesToCreate.forEach((stageKey, index) => {
      const matchingDeadlines = deadlines
        .filter(
          (deadline) =>
            getDeadlineShootId(deadline) === shoot.id &&
            normalizeDeadlineType(deadline) === stageKey
        )
        .sort((a, b) => getDeadlineTime(a) - getDeadlineTime(b));

      const deadline = matchingDeadlines[0];

      let dueDate = deadline ? toIsoString(deadline.dueDate) : undefined;
      if (stageKey === "shooting" && !dueDate) {
        dueDate = shoot.date;
      }

      stages.push({
        id: `${shoot.id}-${stageKey}`,
        stage: stageKey,
        status: index === 0 ? "in_progress" : "not_started",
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

  const getShootProgress = (stages: ShootStage[]) => {
    if (stages.length === 0) return 0;
    const completed = stages.filter(
      (stage) => stage.status === "completed"
    ).length;
    return Math.round((completed / STAGE_ORDER.length) * 100);
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case "completed":
        return CheckCircle;
      case "in_progress":
        return RefreshCw;
      case "blocked":
        return Ban;
      default:
        return Clock;
    }
  };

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
    if (shoot.status === "cancelled") {
      return "cancelled";
    }

    if (shoot.status === "completed") {
      return "completed";
    }

    if (shoot.status === "postponed") {
      return "postponed";
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const shootDate = new Date(shoot.date);
    shootDate.setHours(0, 0, 0, 0);

    if (
      shootDate < today &&
      (!shoot.status || shoot.status === "scheduled" || shoot.status === null)
    ) {
      return "missed";
    }

    return shoot.status || "scheduled";
  };

  const stagesByShoot = shoots.reduce((acc, shoot) => {
    const stages =
      shoot.stages && shoot.stages.length > 0
        ? shoot.stages
        : createPipelineStages(shoot);

    acc[shoot.id] = {
      shoot,
      stages,
    };
    return acc;
  }, {} as Record<string, { shoot: Shoot; stages: ShootStage[] }>);

  const allArchivedShoots = Object.values(stagesByShoot)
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
        new Date(b.shoot.date).getTime() - new Date(a.shoot.date).getTime()
    );

  // Filter by selected client if any
  const archivedShoots = useMemo(() => {
    if (!selectedClientId) {
      return allArchivedShoots;
    }
    return allArchivedShoots.filter(
      ({ shoot }) => shoot.clientId === selectedClientId
    );
  }, [allArchivedShoots, selectedClientId]);

  const cancelledShoots = archivedShoots.filter(
    ({ shoot }) => getEffectiveStatus(shoot) === "cancelled"
  );
  const missedShoots = archivedShoots.filter(
    ({ shoot }) => getEffectiveStatus(shoot) === "missed"
  );
  const completedShoots = archivedShoots.filter(({ shoot, stages }) => {
    const progress = getShootProgress(stages);
    const effectiveStatus = getEffectiveStatus(shoot);
    return progress === 100 && effectiveStatus === "completed";
  });

  if (!session) {
    return null;
  }

  return (
    <DashboardLayout loading={loading} skeleton={<ArchivedPipelineSkeleton />}>
      <div className="space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="text-3xl font-bold text-gray-900 flex items-center gap-2">
              <Archive className="h-8 w-8" />
              Archived Shoot Pipeline Cards
            </h1>
            <p className="text-gray-600 mt-2">
              View cancelled, missed, and completed shoots
            </p>
          </div>
          <Button
            variant="default"
            size="sm"
            onClick={() => router.back()}
            className="transition-colors"
          >
            Close
          </Button>
        </div>

        {/* Client Filter */}
        {clients.length > 0 && (
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center gap-4">
                <div className="flex items-center gap-2">
                  <Filter className="h-4 w-4 text-gray-500" />
                  <span className="text-sm font-medium text-gray-700">
                    Filter by Client:
                  </span>
                </div>
                <Select
                  value={selectedClientId || "all"}
                  onValueChange={(value) => {
                    setSelectedClientId(value === "all" ? null : value);
                    // Update URL without page reload
                    const params = new URLSearchParams(searchParams.toString());
                    if (value === "all") {
                      params.delete("clientId");
                    } else {
                      params.set("clientId", value);
                    }
                    router.push(
                      `/teams/${teamId}/pipeline/archived?${params.toString()}`
                    );
                  }}
                >
                  <SelectTrigger className="w-[250px]">
                    <SelectValue placeholder="All Clients" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Clients</SelectItem>
                    {clients.map((client) => (
                      <SelectItem key={client.id} value={client.id}>
                        {client.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </CardContent>
          </Card>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-gray-600">Cancelled</p>
                  <p className="text-2xl font-bold">{cancelledShoots.length}</p>
                </div>
                <Badge className="bg-red-100 text-red-800 border-red-200">
                  Cancelled
                </Badge>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-gray-600">Missed</p>
                  <p className="text-2xl font-bold">{missedShoots.length}</p>
                </div>
                <Badge className="bg-orange-100 text-orange-800 border-orange-200">
                  Missed
                </Badge>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-gray-600">100% Complete</p>
                  <p className="text-2xl font-bold">{completedShoots.length}</p>
                </div>
                <Badge className="bg-green-100 text-green-800 border-green-200">
                  Complete
                </Badge>
              </div>
            </CardContent>
          </Card>
        </div>

        {archivedShoots.length === 0 ? (
          <Card>
            <CardContent className="text-center py-12">
              <Camera className="h-12 w-12 text-gray-400 mx-auto mb-4" />
              <p className="text-gray-500">No archived shoots found.</p>
              <p className="text-xs text-gray-400 mt-2">
                Archived shoots include: cancelled, missed, or 100% completed
                shoots
              </p>
            </CardContent>
          </Card>
        ) : (
          <ShootPipelineCards
            shoots={archivedShoots.map(({ shoot }) => ({
              id: shoot.id,
              title: shoot.title,
              date: shoot.date,
              status: shoot.status,
              client: shoot.client,
              team: shoot.team,
              stages: stagesByShoot[shoot.id]?.stages,
              shootStages: stagesByShoot[shoot.id]?.stages,
            }))}
            teamMembers={teamMembers}
            deadlines={deadlines.map((deadline) => ({
              id: deadline.id,
              title: deadline.title,
              type: deadline.type,
              dueDate: deadline.dueDate,
              shootId: deadline.shootId,
              status: deadline.priority, // Using priority as status
              metadata: deadline.metadata,
              shoot: deadline.shoot,
            }))}
            teamId={teamId}
            onStagesUpdated={fetchData}
            canPerformActions={true}
            showArchived={true}
          />
        )}
      </div>
    </DashboardLayout>
  );
}
