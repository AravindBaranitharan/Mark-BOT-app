"use client";

import { useSession } from "next-auth/react";
import { logger } from "@/lib/logger";
import { useRouter, usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Users,
  Search,
  Filter,
  Grid3X3,
  List,
  TrendingUp,
  Calendar,
  Edit,
  Save,
  X,
  AlertTriangle,
} from "lucide-react";
import { TeamCard } from "@/components/teams/team-card";
import { SortableTeamCard } from "@/components/teams/sortable-team-card";
import { CreateTeamDialog } from "@/components/teams/create-team-dialog";
import { EditTeamDialog } from "@/components/teams/edit-team-dialog";
import { TeamDetailsDialog } from "@/components/teams/team-details-dialog";
import { DashboardLayout } from "@/components/layout/dashboard-layout";
import { TeamsSkeleton } from "@/components/layout/skeletons";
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
import { toast } from "sonner";
import { useTeams } from "@/contexts/team-context";
import { getTeamTypeDefinition } from "@/lib/constants/team-types";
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
  rectSortingStrategy,
} from "@dnd-kit/sortable";

interface TeamType {
  id: string;
  name: string;
  color: string;
  icon?: string;
}

interface TeamMember {
  id: string;
  name: string;
  email: string;
  avatar?: string;
  role: "manager" | "member";
  title?: string | null;
  teamId: string; // Required for compatibility with dialog
}

interface Team {
  id: string;
  name: string;
  description?: string;
  teamTypeId: string;
  teamType?: TeamType;
  isActive: boolean;
  showInSidebar?: boolean;
  createdAt: string;
  members: TeamMember[];
  clients?: number; // Always a count for the teams page
  projects?: number;
  color?: string;
}

// Full team details interface for the dialog
interface TeamDetails {
  id: string;
  name: string;
  description?: string;
  teamTypeId: string;
  teamType?: TeamType;
  isActive: boolean;
  showInSidebar?: boolean;
  createdAt: string;
  members: TeamMember[];
  clients?: Array<{
    id: string;
    name: string;
    email: string;
    company?: string;
  }>;
  projects?: number;
  color?: string;
}

export default function TeamsPage() {
  const { data: session } = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const { refreshTeams } = useTeams();
  const [teams, setTeams] = useState<Team[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [filterStatus, setFilterStatus] = useState<
    "all" | "active" | "inactive"
  >("all");
  const [selectedTeam, setSelectedTeam] = useState<TeamDetails | null>(null);
  const [showTeamDetails, setShowTeamDetails] = useState(false);
  const [teamToEdit, setTeamToEdit] = useState<Team | null>(null);
  const [showEditDialog, setShowEditDialog] = useState(false);
  const [teamToDelete, setTeamToDelete] = useState<Team | null>(null);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  // Drag-and-drop state
  const [isEditMode, setIsEditMode] = useState(false);
  const [originalOrder, setOriginalOrder] = useState<string[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);

  // Drag-and-drop sensors
  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  // Reset loading when route changes
  useEffect(() => {
    setLoading(true);
  }, [pathname]);

  useEffect(() => {
    const fetchTeams = async () => {
      try {
        setLoading(true);
        const response = await fetch("/api/teams");
        const data = await response.json();

        if (data.success) {
          setTeams(data.data || []);
        } else {
          setTeams([]);
        }
      } catch (error) {
        logger.error("Failed to fetch teams:", error);
        setTeams([]);
      } finally {
        setLoading(false);
      }
    };

    if (session?.user?.id) {
      fetchTeams();
    } else if (session === null) {
      // Session is not available yet, keep loading
      setLoading(true);
    }
  }, [session, pathname]);

  const userRole = session?.user?.role || "TEAM_MEMBER";
  const canCreateTeams = userRole === "DIRECTOR";
  const canReorderTeams = ["DIRECTOR", "PROJECT_MANAGER"].includes(userRole);

  const filteredTeams = teams.filter((team) => {
    const matchesSearch =
      team.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      team.description?.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesFilter =
      filterStatus === "all" ||
      (filterStatus === "active" && team.isActive) ||
      (filterStatus === "inactive" && !team.isActive);
    return matchesSearch && matchesFilter;
  });

  const handleTeamCreated = async () => {
    // Refresh teams list
    try {
      const response = await fetch("/api/teams");
      const data = await response.json();
      if (data.success) {
        setTeams(data.data || []);
        // Notify sidebar to refresh teams
        refreshTeams();
      }
    } catch (error) {
      logger.error("Failed to refresh teams:", error);
    }
  };

  const handleEditTeam = (team: Team) => {
    setTeamToEdit(team);
    setShowEditDialog(true);
  };

  const handleTeamUpdated = async () => {
    // Refresh teams list
    try {
      const response = await fetch("/api/teams");
      const data = await response.json();
      if (data.success) {
        setTeams(data.data || []);
        // Notify sidebar to refresh teams
        refreshTeams();
      }
    } catch (error) {
      logger.error("Failed to refresh teams:", error);
    }
  };

  const handleDeleteTeam = (team: Team) => {
    setTeamToDelete(team);
    setShowDeleteDialog(true);
  };

  const confirmDeleteTeam = async () => {
    if (!teamToDelete) return;

    try {
      setIsDeleting(true);
      const response = await fetch(`/api/teams/${teamToDelete.id}`, {
        method: "DELETE",
      });

      const result = await response.json();

      if (response.ok && result.success) {
        setTeams(teams.filter((t) => t.id !== teamToDelete.id));
        toast.success(`Team "${teamToDelete.name}" deleted successfully!`);
        setShowDeleteDialog(false);
        setTeamToDelete(null);
        // Notify sidebar to refresh teams
        refreshTeams();
      } else {
        toast.error(result.error || "Failed to delete team");
      }
    } catch (error) {
      logger.error("Failed to delete team:", error);
      toast.error("Failed to delete team. Please try again.");
    } finally {
      setIsDeleting(false);
    }
  };

  const handleViewDetails = async (team: Team) => {
    try {
      // Fetch full team details with client objects
      const response = await fetch(`/api/teams/${team.id}`);
      const data = await response.json();

      if (data.success) {
        setSelectedTeam(data.data);
        setShowTeamDetails(true);
      } else {
        toast.error("Failed to load team details");
      }
    } catch (error) {
      logger.error("Failed to fetch team details:", error);
      toast.error("Failed to load team details");
    }
  };

  // Drag-and-drop handlers
  const handleEditModeToggle = () => {
    if (!isEditMode) {
      // Entering edit mode - save current order
      setOriginalOrder(filteredTeams.map((team) => team.id));
      setIsEditMode(true);
    } else {
      // Exiting edit mode - restore original order
      const originalTeams = originalOrder
        .map((id) => teams.find((t) => t.id === id))
        .filter((t): t is Team => t !== undefined);
      setTeams([
        ...originalTeams,
        ...teams.filter((t) => !originalOrder.includes(t.id)),
      ]);
      setIsEditMode(false);
      setActiveId(null);
    }
  };

  const handleSaveOrder = async () => {
    try {
      setIsSaving(true);
      const teamIds = filteredTeams.map((team) => team.id);

      const response = await fetch("/api/teams/reorder", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ teamIds }),
      });

      const data = await response.json();

      if (data.success) {
        toast.success("Team order saved successfully");
        setIsEditMode(false);
        setOriginalOrder([]);
        setActiveId(null);
        // Refresh teams to get updated order
        const refreshResponse = await fetch("/api/teams");
        const refreshData = await refreshResponse.json();
        if (refreshData.success) {
          setTeams(refreshData.data || []);
        }
      } else {
        toast.error(data.error || "Failed to save team order");
      }
    } catch (error) {
      logger.error("Failed to save team order:", error);
      toast.error("Failed to save team order. Please try again.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(event.active.id as string);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;

    if (over && active.id !== over.id) {
      setTeams((teams) => {
        const oldIndex = teams.findIndex((team) => team.id === active.id);
        const newIndex = teams.findIndex((team) => team.id === over.id);
        return arrayMove(teams, oldIndex, newIndex);
      });
    }

    setActiveId(null);
  };

  const handleDragCancel = () => {
    setActiveId(null);
  };

  // Get the active team for drag overlay
  const activeTeam = activeId
    ? filteredTeams.find((team) => team.id === activeId)
    : null;

  return (
    <DashboardLayout loading={loading} skeleton={<TeamsSkeleton />}>
      {/* Header */}
      <div className="mb-6 sm:mb-8">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-gray-900 dark:text-white flex items-center space-x-2">
              <Users className="h-6 w-6 sm:h-8 sm:w-8" />
              <span>Teams</span>
            </h1>
            <p className="text-sm sm:text-base text-gray-600 dark:text-gray-300 mt-2">
              Manage your teams and team members
            </p>
          </div>
          <div className="flex items-center gap-2">
            {canReorderTeams && (
              <>
                {!isEditMode ? (
                  <Button
                    variant="outline"
                    onClick={handleEditModeToggle}
                    className="flex items-center gap-2"
                  >
                    <Edit className="h-4 w-4" />
                    Edit Order
                  </Button>
                ) : (
                  <>
                    <Button
                      variant="outline"
                      onClick={handleEditModeToggle}
                      className="flex items-center gap-2"
                    >
                      <X className="h-4 w-4" />
                      Cancel
                    </Button>
                    <Button
                      onClick={handleSaveOrder}
                      disabled={isSaving}
                      className="flex items-center gap-2"
                    >
                      <Save className="h-4 w-4" />
                      {isSaving ? "Saving..." : "Save Order"}
                    </Button>
                  </>
                )}
              </>
            )}
            {canCreateTeams && (
              <CreateTeamDialog onTeamCreated={handleTeamCreated} />
            )}
          </div>
        </div>
      </div>

      {/* Filters and Search */}
      <div className="mb-6" />

      {/* Teams Grid/List */}
      {filteredTeams.length === 0 ? (
        <Card>
          <CardContent className="text-center py-12">
            <Users className="h-12 w-12 mx-auto mb-4 text-muted-foreground" />
            <h3 className="text-lg font-semibold mb-2">No teams found</h3>
            <p className="text-muted-foreground mb-4">
              {searchTerm || filterStatus !== "all"
                ? "Try adjusting your search or filter criteria"
                : "Get started by creating your first team"}
            </p>
            {canCreateTeams && !searchTerm && filterStatus === "all" && (
              <CreateTeamDialog onTeamCreated={handleTeamCreated} />
            )}
          </CardContent>
        </Card>
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
          onDragCancel={handleDragCancel}
        >
          <SortableContext
            items={filteredTeams.map((t) => t.id)}
            strategy={rectSortingStrategy}
          >
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
              {filteredTeams.map((team) => (
                <SortableTeamCard
                  key={team.id}
                  team={team as any}
                  onDelete={handleDeleteTeam as any}
                  onViewDetails={handleViewDetails as any}
                  userRole={userRole}
                  isEditMode={isEditMode}
                  disabled={isSaving}
                />
              ))}
            </div>
          </SortableContext>
          <DragOverlay>
            {activeTeam ? (
              <div
                className="rounded-xl"
                style={{
                  transform: "rotate(3deg)",
                  transformOrigin: "center center",
                  width: "100%",
                  maxWidth: "100%",
                }}
              >
                <TeamCard
                  team={activeTeam as any}
                  userRole={userRole}
                  className={`py-4 gap-2 ${isEditMode ? "pl-6" : ""}`}
                />
              </div>
            ) : null}
          </DragOverlay>
        </DndContext>
      )}

      {/* Team Details Dialog */}
      <TeamDetailsDialog
        team={selectedTeam as any}
        open={showTeamDetails}
        onOpenChange={setShowTeamDetails}
        onTeamUpdated={handleTeamUpdated}
        onEditTeam={(t) => {
          setShowTeamDetails(false);
          handleEditTeam(t as any);
        }}
      />

      {/* Edit Team Dialog */}
      <EditTeamDialog
        team={teamToEdit}
        open={showEditDialog}
        onOpenChange={setShowEditDialog}
        onTeamUpdated={handleTeamUpdated}
      />

      {/* Delete Confirmation Dialog */}
      <AlertDialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Are you sure?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete the team{" "}
              <span className="font-semibold text-foreground">
                &quot;{teamToDelete?.name}&quot;
              </span>
              . This action cannot be undone.
              {teamToDelete && teamToDelete.members.length > 0 && (
                <div className="mt-3 p-3 bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800 rounded-md">
                  <p className="text-sm text-amber-800 dark:text-amber-200 flex items-start gap-1.5">
                    <AlertTriangle className="h-4 w-4 flex-shrink-0 mt-0.5" />
                    <span>
                      This team has {teamToDelete.members.length} member
                      {teamToDelete.members.length > 1 ? "s" : ""}. They will be
                      removed from this team.
                    </span>
                  </p>
                </div>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDeleteTeam}
              disabled={isDeleting}
              className="bg-red-600 hover:bg-red-700 focus:ring-red-600"
            >
              {isDeleting ? "Deleting..." : "Delete Team"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </DashboardLayout>
  );
}
