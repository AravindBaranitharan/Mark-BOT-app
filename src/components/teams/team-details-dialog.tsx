"use client";

import { useState, useEffect, useCallback } from "react";
import { useSession } from "next-auth/react";
import { logger } from "@/lib/logger";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  ArrowRightLeft,
  Edit,
  MoreVertical,
  Pencil,
  UserPlus,
  UserX,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { getTeamTypeIconComponent } from "@/lib/icons/team-type-icon";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { TeamRoleField } from "./team-role-field";
import { EditTeamRoleDialog } from "./edit-team-role-dialog";

interface TeamMember {
  id: string;
  name: string;
  email: string;
  avatar?: string;
  role: string;
  title?: string | null;
  teamId: string;
}

interface Client {
  id: string;
  name: string;
  email: string;
  company?: string;
  teamId: string;
}

interface TeamType {
  id: string;
  name: string;
  color: string;
  icon?: string;
}

interface Team {
  id: string;
  name: string;
  description?: string;
  teamTypeId: string;
  teamType?: TeamType;
  members: TeamMember[];
  clients?: Client[];
  isActive: boolean;
  showInSidebar?: boolean;
  color?: string;
}

interface TeamDetailsDialogProps {
  team: Team | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onTeamUpdated?: () => void;
  /** Opens the edit form for this team (shown to Directors and Project Managers) */
  onEditTeam?: (team: Team) => void;
}

export function TeamDetailsDialog({
  team,
  open,
  onOpenChange,
  onTeamUpdated,
  onEditTeam,
}: TeamDetailsDialogProps) {
  const { data: session } = useSession();
  const [loading, setLoading] = useState(false);
  const [members, setMembers] = useState<TeamMember[]>(team?.members ?? []);
  const [clients, setClients] = useState<Client[]>(team?.clients ?? []);
  const [availableStaff, setAvailableStaff] = useState<TeamMember[]>([]);
  const [availableClients, setAvailableClients] = useState<Client[]>([]);
  const [availableTeams, setAvailableTeams] = useState<Team[]>([]);
  // Directors and Project Managers manage everything. A Team Manager can add
  // members and set team roles, but only on a team they manage themselves
  // (the API enforces the same rules).
  const userRole = session?.user?.role;
  const canFullyManage = userRole === "DIRECTOR" || userRole === "PROJECT_MANAGER";
  const managesThisTeam =
    userRole === "TEAM_MANAGER" &&
    !!session?.user?.id &&
    members.some((m) => m.id === session.user.id && m.role === "manager");
  const canAddMembers = canFullyManage || managesThisTeam;
  const [showAddMember, setShowAddMember] = useState(false);
  const [showAddClient, setShowAddClient] = useState(false);
  const [showReassignDialog, setShowReassignDialog] = useState(false);
  const [showRemoveDialog, setShowRemoveDialog] = useState(false);
  const [selectedMember, setSelectedMember] = useState<TeamMember | null>(null);
  const [selectedTargetTeam, setSelectedTargetTeam] = useState<string>("");
  const [selectedStaffId, setSelectedStaffId] = useState<string>("");
  const [newMemberTitle, setNewMemberTitle] = useState<string>("");
  const [roleEditMember, setRoleEditMember] = useState<TeamMember | null>(null);
  const [selectedClientIds, setSelectedClientIds] = useState<string[]>([]);
  const [clientSearch, setClientSearch] = useState("");
  const [showTransferClientDialog, setShowTransferClientDialog] =
    useState(false);
  const [clientToTransfer, setClientToTransfer] = useState<Client | null>(null);
  const [targetTeamForClient, setTargetTeamForClient] = useState<string>("");

  useEffect(() => {
    setMembers(team?.members ?? []);
    setClients(team?.clients ?? []);
  }, [team]);

  useEffect(() => {
    if (!showAddMember) {
      setSelectedStaffId("");
      setNewMemberTitle("");
    }
  }, [showAddMember]);

  useEffect(() => {
    if (!showAddClient) {
      setSelectedClientIds([]);
      setClientSearch("");
    }
  }, [showAddClient]);

  const TeamIcon = getTeamTypeIconComponent(team?.teamType?.icon);

  const fetchAvailableStaff = useCallback(async () => {
    try {
      const response = await fetch("/api/staff");
      const result = await response.json();

      if (result.success) {
        // Filter out staff already in this team. A Team Manager can only bring
        // in people who aren't on a team yet (moving people stays with
        // Directors and Project Managers).
        const filteredStaff = result.data.filter(
          (staff: TeamMember) =>
            !members.some((member) => member.id === staff.id) &&
            (canFullyManage || !staff.teamId)
        );
        setAvailableStaff(filteredStaff);
      }
    } catch (error) {
      logger.error("Failed to fetch staff:", error);
    }
  }, [members, canFullyManage]);

  const fetchAvailableClients = useCallback(async () => {
    try {
      const response = await fetch("/api/clients");
      const result = await response.json();

      if (result.success) {
        // Filter out clients already assigned to this team
        const filteredClients = result.data.filter(
          (client: Client) => !clients.some((c) => c.id === client.id)
        );
        setAvailableClients(filteredClients);
      }
    } catch (error) {
      logger.error("Failed to fetch clients:", error);
    }
  }, [clients]);

  const fetchAvailableTeams = useCallback(async () => {
    try {
      const response = await fetch("/api/teams");
      const result = await response.json();

      if (result.success) {
        // Filter out current team
        const filteredTeams = result.data.filter(
          (t: Team) => t.id !== team?.id
        );
        setAvailableTeams(filteredTeams);
      }
    } catch (error) {
      logger.error("Failed to fetch teams:", error);
    }
  }, [team?.id]);

  useEffect(() => {
    if (team && open) {
      fetchAvailableStaff();
      if (team.teamTypeId === "content-creation") {
        fetchAvailableClients();
      }
      fetchAvailableTeams();
    }
  }, [
    team,
    open,
    fetchAvailableStaff,
    fetchAvailableClients,
    fetchAvailableTeams,
  ]);

  const handleAddMember = async (memberId: string) => {
    if (!team) return;

    try {
      setLoading(true);
      const response = await fetch(`/api/staff/${memberId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ teamId: team.id }),
      });

      const result = await response.json();

      if (result.success) {
        // The staff endpoint creates the membership as a plain "member"; the
        // optional team role is saved on the membership right after.
        let savedTitle: string | null = null;
        const titleToSave = newMemberTitle.trim();
        if (titleToSave) {
          const titleResponse = await fetch(
            `/api/teams/${team.id}/members/${memberId}`,
            {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ title: titleToSave }),
            }
          );
          const titleResult = await titleResponse.json().catch(() => null);
          if (titleResult?.success) {
            savedTitle = titleToSave;
          } else {
            toast.error(
              titleResult?.error ||
                "Member added, but the team role could not be saved"
            );
          }
        }

        const staff = availableStaff.find((s) => s.id === memberId);
        if (staff) {
          const newMember: TeamMember = {
            id: staff.id,
            name: staff.name,
            email: staff.email,
            avatar: staff.avatar,
            role: "member",
            title: savedTitle,
            teamId: team.id,
          };
          setMembers((prev) => [...prev, newMember]);
          setAvailableStaff((prev) =>
            prev.filter((staffMember) => staffMember.id !== memberId)
          );
        }
        toast.success("Member added to team successfully!");
        setShowAddMember(false);
        setSelectedStaffId("");
        onTeamUpdated?.();
      } else {
        toast.error(result.error || "Failed to add member");
      }
    } catch (error) {
      logger.error("Add member error:", error);
      toast.error("Failed to add member");
    } finally {
      setLoading(false);
    }
  };

  // Switch a member between "member" and "manager" (access level in the team)
  const handleChangeAccessRole = async (
    member: TeamMember,
    newRole: "manager" | "member"
  ) => {
    if (!team) return;

    try {
      setLoading(true);
      const response = await fetch(
        `/api/teams/${team.id}/members/${member.id}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ role: newRole }),
        }
      );
      const result = await response.json();

      if (result.success) {
        setMembers((prev) =>
          prev.map((m) => (m.id === member.id ? { ...m, role: newRole } : m))
        );
        toast.success(`${member.name} is now a ${newRole}`);
        onTeamUpdated?.();
      } else {
        toast.error(result.error || "Failed to update role");
      }
    } catch (error) {
      logger.error("Update member role error:", error);
      toast.error("Failed to update role");
    } finally {
      setLoading(false);
    }
  };

  const handleRemoveMember = async () => {
    if (!team || !selectedMember) return;

    try {
      setLoading(true);
      const response = await fetch(
        `/api/teams/${team.id}/members/${selectedMember.id}`,
        {
          method: "DELETE",
        }
      );

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({
          error: "Failed to remove member",
        }));
        toast.error(errorData.error || "Failed to remove member");
        return;
      }

      toast.success("Member removed from team successfully!");
      setShowRemoveDialog(false);
      setSelectedMember(null);
      setMembers((prev) =>
        prev.filter((member) => member.id !== selectedMember.id)
      );
      setAvailableStaff((prev) => {
        const exists = prev.some(
          (staffMember) => staffMember.id === selectedMember.id
        );
        if (exists) return prev;
        const restoredStaff: TeamMember = {
          id: selectedMember.id,
          name: selectedMember.name,
          email: selectedMember.email,
          role: selectedMember.role,
          avatar: selectedMember.avatar,
          teamId: "",
        };
        return [...prev, restoredStaff];
      });
      onTeamUpdated?.();
    } catch (error) {
      logger.error("Remove member error:", error);
      toast.error("Failed to remove member");
    } finally {
      setLoading(false);
    }
  };

  const handleReassignMember = async () => {
    if (!team || !selectedMember || !selectedTargetTeam) return;

    try {
      setLoading(true);
      const response = await fetch(
        `/api/teams/${team.id}/members/${selectedMember.id}/reassign`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ targetTeamId: selectedTargetTeam }),
        }
      );

      const result = await response.json();

      if (result.success) {
        toast.success("Member reassigned successfully!");
        setShowReassignDialog(false);
        setSelectedMember(null);
        setSelectedTargetTeam("");
        setMembers((prev) =>
          prev.filter((member) => member.id !== selectedMember.id)
        );
        onTeamUpdated?.();
      } else {
        toast.error(result.error || "Failed to reassign member");
      }
    } catch (error) {
      logger.error("Reassign member error:", error);
      toast.error("Failed to reassign member");
    } finally {
      setLoading(false);
    }
  };

  const handleAssignClients = async (clientIds: string[]) => {
    if (!team || clientIds.length === 0) return;

    try {
      setLoading(true);
      const response = await fetch(`/api/teams/${team.id}/clients`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientIds }),
      });

      const result = await response.json();

      if (result.success) {
        const assigned = availableClients.filter((client) =>
          clientIds.includes(client.id)
        );
        setClients((prev) => [...prev, ...assigned]);
        setAvailableClients((prev) =>
          prev.filter((client) => !clientIds.includes(client.id))
        );
        toast.success(
          clientIds.length === 1
            ? "Client assigned to team successfully!"
            : `${clientIds.length} clients assigned to team successfully!`
        );
        setShowAddClient(false);
        onTeamUpdated?.();
      } else {
        toast.error(result.error || "Failed to assign clients");
      }
    } catch (error) {
      logger.error("Assign client error:", error);
      toast.error("Failed to assign clients");
    } finally {
      setLoading(false);
    }
  };

  const handleRemoveClient = async (clientId: string) => {
    if (!team) return;

    try {
      setLoading(true);
      const response = await fetch(
        `/api/teams/${team.id}/clients/${clientId}`,
        {
          method: "DELETE",
        }
      );

      const result = await response.json();

      if (result.success) {
        toast.success("Client removed from team successfully!");
        setClients((prev) => prev.filter((client) => client.id !== clientId));
        const removedClient = clients.find((client) => client.id === clientId);
        if (removedClient) {
          setAvailableClients((prev) => {
            if (prev.some((client) => client.id === removedClient.id)) {
              return prev;
            }
            return [...prev, removedClient];
          });
        }
        onTeamUpdated?.();
      } else {
        toast.error(result.error || "Failed to remove client");
      }
    } catch (error) {
      logger.error("Remove client error:", error);
      toast.error("Failed to remove client");
    } finally {
      setLoading(false);
    }
  };

  const handleTransferClient = async () => {
    if (!team || !clientToTransfer || !targetTeamForClient) return;

    try {
      setLoading(true);
      const response = await fetch(
        `/api/teams/${targetTeamForClient}/clients`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ clientId: clientToTransfer.id }),
        }
      );

      const result = await response.json();

      // Adding to the target keeps the client here too, so take it off this team to finish the move
      if (result.success && team) {
        const removal = await fetch(
          `/api/teams/${team.id}/clients/${clientToTransfer.id}`,
          { method: "DELETE" }
        );
        const removed = await removal.json();
        if (!removed.success) {
          toast.error(removed.error || "Added to the new team, but could not remove it from this one");
        }
      }

      if (result.success) {
        toast.success("Client transferred successfully!");
        setClients((prev) =>
          prev.filter((client) => client.id !== clientToTransfer.id)
        );
        setAvailableClients((prev) => {
          if (prev.some((client) => client.id === clientToTransfer.id)) {
            return prev;
          }
          return [...prev, clientToTransfer];
        });
        setShowTransferClientDialog(false);
        setClientToTransfer(null);
        setTargetTeamForClient("");
        onTeamUpdated?.();
      } else {
        toast.error(result.error || "Failed to transfer client");
      }
    } catch (error) {
      logger.error("Transfer client error:", error);
      toast.error("Failed to transfer client");
    } finally {
      setLoading(false);
    }
  };

  if (!team) return null;

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-5xl w-[90vw] max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-white">
              <span className="flex items-center gap-2">
                <TeamIcon className="h-5 w-5 sm:h-6 sm:w-6 text-muted-foreground flex-shrink-0" />
                <span className="truncate">{team.name}</span>
                {canFullyManage && onEditTeam && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="ml-auto mr-6 flex-shrink-0"
                    onClick={() => onEditTeam(team)}
                  >
                    <Edit className="h-4 w-4 mr-2" />
                    Edit Team
                  </Button>
                )}
              </span>
            </DialogTitle>
            <div className="mt-2">
              {team.teamType && (
                <Badge
                  variant="secondary"
                  className="text-xs sm:text-sm font-medium"
                  style={{
                    backgroundColor: team.teamType.color,
                    color: "white",
                  }}
                >
                  {team.teamType.name}
                </Badge>
              )}
            </div>
          </DialogHeader>

          <div className="space-y-8 mt-6">
            {/* Team Members Section */}
            <div>
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-semibold text-gray-900">
                  Team Members ({members.length})
                </h3>
                {canAddMembers && (
                  <Button
                    size="sm"
                    onClick={() => setShowAddMember(true)}
                    disabled={availableStaff.length === 0}
                  >
                    <UserPlus className="h-4 w-4 mr-2" />
                    Add Member
                  </Button>
                )}
              </div>

              <div className="border rounded-lg">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="font-semibold">Name</TableHead>
                      <TableHead className="font-semibold">Role</TableHead>
                      <TableHead className="font-semibold">Team Role</TableHead>
                      <TableHead className="font-semibold text-right">
                        Actions
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {members.length === 0 ? (
                      <TableRow>
                        <TableCell
                          colSpan={4}
                          className="text-center py-8 text-gray-500"
                        >
                          <Users className="h-8 w-8 mx-auto mb-2" />
                          No members assigned to this team
                        </TableCell>
                      </TableRow>
                    ) : (
                      members.map((member) => (
                        <TableRow key={member.id}>
                          <TableCell className="font-medium">
                            <div className="flex items-center gap-3">
                              <Avatar className="h-8 w-8">
                                <AvatarImage src={member.avatar} />
                                <AvatarFallback>
                                  {member.name.charAt(0).toUpperCase()}
                                </AvatarFallback>
                              </Avatar>
                              <span>{member.name}</span>
                            </div>
                          </TableCell>
                          <TableCell>
                            <Badge variant="secondary" className="capitalize">
                              {member.role}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            {member.title ? (
                              <span className="text-sm">{member.title}</span>
                            ) : (
                              <span className="text-sm text-muted-foreground">
                                —
                              </span>
                            )}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex items-center justify-end gap-2">
                              {canAddMembers && (
                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <Button
                                    variant="outline"
                                    size="icon"
                                    className="h-8 w-8"
                                    disabled={loading}
                                    aria-label={`More options for ${member.name}`}
                                  >
                                    <MoreVertical className="h-4 w-4" />
                                  </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end">
                                  <DropdownMenuItem
                                    onClick={() => setRoleEditMember(member)}
                                  >
                                    <Pencil className="h-4 w-4 mr-2" />
                                    Edit Team Role
                                  </DropdownMenuItem>
                                  {canFullyManage && (
                                    <>
                                      {member.role === "manager" ? (
                                        <DropdownMenuItem
                                          onClick={() =>
                                            handleChangeAccessRole(member, "member")
                                          }
                                        >
                                          <Users className="h-4 w-4 mr-2" />
                                          Make Member
                                        </DropdownMenuItem>
                                      ) : (
                                        <DropdownMenuItem
                                          onClick={() =>
                                            handleChangeAccessRole(member, "manager")
                                          }
                                        >
                                          <Users className="h-4 w-4 mr-2" />
                                          Make Manager
                                        </DropdownMenuItem>
                                      )}
                                      <DropdownMenuItem
                                        onClick={() => {
                                          setSelectedMember(member);
                                          setShowReassignDialog(true);
                                        }}
                                      >
                                        <ArrowRightLeft className="h-4 w-4 mr-2" />
                                        Change Team
                                      </DropdownMenuItem>
                                      <DropdownMenuSeparator />
                                      <DropdownMenuItem
                                        onClick={() => {
                                          setSelectedMember(member);
                                          setShowRemoveDialog(true);
                                        }}
                                        className="text-red-600 focus:text-red-600"
                                      >
                                        <UserX className="h-4 w-4 mr-2" />
                                        Remove
                                      </DropdownMenuItem>
                                    </>
                                  )}
                                </DropdownMenuContent>
                              </DropdownMenu>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            </div>

            {/* Clients Section */}
            {(
              <div>
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-lg font-semibold text-gray-900">
                    Clients ({clients.length})
                  </h3>
                  <Button
                    size="sm"
                    onClick={() => setShowAddClient(true)}
                    disabled={availableClients.length === 0}
                  >
                    <UserPlus className="h-4 w-4 mr-2" />
                    Add Client
                  </Button>
                </div>

                <div className="border rounded-lg">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="font-semibold">
                          Client Name
                        </TableHead>
                        <TableHead className="font-semibold">
                          Niche/Industry
                        </TableHead>
                        <TableHead className="font-semibold text-right">
                          Actions
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {clients.length === 0 ? (
                        <TableRow>
                          <TableCell
                            colSpan={3}
                            className="text-center py-8 text-gray-500"
                          >
                            <Users className="h-8 w-8 mx-auto mb-2" />
                            No clients assigned to this team
                          </TableCell>
                        </TableRow>
                      ) : (
                        clients.map((client) => (
                          <TableRow key={client.id}>
                            <TableCell className="font-medium">
                              {client.name}
                            </TableCell>
                            <TableCell>{client.company || "N/A"}</TableCell>
                            <TableCell className="text-right">
                              <div className="flex items-center justify-end gap-2">
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => {
                                    setClientToTransfer(client);
                                    setTargetTeamForClient("");
                                    setShowTransferClientDialog(true);
                                  }}
                                >
                                  Transfer Client
                                </Button>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => handleRemoveClient(client.id)}
                                  className="text-red-600 hover:text-red-700"
                                >
                                  Delete
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Add Member Dialog */}
      <Dialog open={showAddMember} onOpenChange={setShowAddMember}>
        <DialogContent className="sm:max-w-[460px]">
          <DialogHeader>
            <DialogTitle>Add Member to Team</DialogTitle>
            <DialogDescription>
              Select a staff member to add to {team?.name}
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!selectedStaffId) {
                toast.error("Please select a staff member");
                return;
              }
              handleAddMember(selectedStaffId);
            }}
            className="space-y-6"
          >
            <div className="space-y-2">
              <Select
                value={selectedStaffId}
                onValueChange={setSelectedStaffId}
                disabled={availableStaff.length === 0}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select a staff member" />
                </SelectTrigger>
                <SelectContent>
                  {availableStaff.length === 0 ? (
                    <SelectItem value="__no_staff" disabled>
                      No staff members available
                    </SelectItem>
                  ) : (
                    availableStaff.map((staff) => (
                      <SelectItem key={staff.id} value={staff.id}>
                        <div className="flex items-center gap-2">
                          <Avatar className="h-6 w-6">
                            <AvatarImage src={staff.avatar} />
                            <AvatarFallback className="text-xs">
                              {staff.name.charAt(0).toUpperCase()}
                            </AvatarFallback>
                          </Avatar>
                          <span>{staff.name}</span>
                        </div>
                      </SelectItem>
                    ))
                  )}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Team Role (Optional)</Label>
              <TeamRoleField
                value={newMemberTitle}
                onChange={setNewMemberTitle}
                disabled={loading}
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowAddMember(false)}
                disabled={loading}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={loading || !selectedStaffId}>
                {loading ? "Adding..." : "Assign Member"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Add Client Dialog */}
      <Dialog open={showAddClient} onOpenChange={setShowAddClient}>
        <DialogContent className="sm:max-w-[460px]">
          <DialogHeader>
            <DialogTitle>Assign Clients to Team</DialogTitle>
            <DialogDescription>
              Select one or more clients to assign to {team?.name}
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (selectedClientIds.length === 0) {
                toast.error("Please select at least one client");
                return;
              }
              handleAssignClients(selectedClientIds);
            }}
            className="space-y-4"
          >
            {(() => {
              const term = clientSearch.trim().toLowerCase();
              const visible = term
                ? availableClients.filter((c) =>
                    `${c.name} ${c.company ?? ""} ${c.email ?? ""}`
                      .toLowerCase()
                      .includes(term)
                  )
                : availableClients;
              const allVisibleSelected =
                visible.length > 0 &&
                visible.every((c) => selectedClientIds.includes(c.id));
              return (
                <div className="space-y-2">
                  <Input
                    value={clientSearch}
                    onChange={(e) => setClientSearch(e.target.value)}
                    placeholder="Search clients"
                  />
                  <div className="flex items-center justify-between text-sm">
                    <label className="flex cursor-pointer items-center gap-2">
                      <Checkbox
                        checked={allVisibleSelected}
                        disabled={visible.length === 0}
                        onCheckedChange={(checked) =>
                          setSelectedClientIds((prev) =>
                            checked
                              ? Array.from(
                                  new Set([...prev, ...visible.map((c) => c.id)])
                                )
                              : prev.filter(
                                  (id) => !visible.some((c) => c.id === id)
                                )
                          )
                        }
                      />
                      Select all{term ? " shown" : ""}
                    </label>
                    <span className="text-muted-foreground">
                      {selectedClientIds.length} selected
                    </span>
                  </div>
                  <div className="max-h-64 space-y-1 overflow-y-auto rounded-md border p-2">
                    {visible.length === 0 ? (
                      <p className="p-2 text-sm text-muted-foreground">
                        No clients available
                      </p>
                    ) : (
                      visible.map((client) => (
                        <label
                          key={client.id}
                          className="flex cursor-pointer items-center gap-3 rounded px-2 py-1.5 hover:bg-muted"
                        >
                          <Checkbox
                            checked={selectedClientIds.includes(client.id)}
                            onCheckedChange={() =>
                              setSelectedClientIds((prev) =>
                                prev.includes(client.id)
                                  ? prev.filter((id) => id !== client.id)
                                  : [...prev, client.id]
                              )
                            }
                          />
                          <div className="min-w-0">
                            <div className="truncate text-sm font-medium">
                              {client.name}
                            </div>
                            <div className="truncate text-xs text-muted-foreground">
                              {client.company || client.email}
                            </div>
                          </div>
                        </label>
                      ))
                    )}
                  </div>
                </div>
              );
            })()}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowAddClient(false)}
                disabled={loading}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={loading || selectedClientIds.length === 0}
              >
                {loading
                  ? "Assigning..."
                  : selectedClientIds.length > 1
                    ? `Assign ${selectedClientIds.length} Clients`
                    : "Assign Client"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Reassign Member Dialog */}
      <AlertDialog
        open={showReassignDialog}
        onOpenChange={setShowReassignDialog}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reassign Team Member</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to reassign {selectedMember?.name} to
              another team?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="py-4">
            <Select
              onValueChange={setSelectedTargetTeam}
              value={selectedTargetTeam}
            >
              <SelectTrigger>
                <SelectValue placeholder="Select target team" />
              </SelectTrigger>
              <SelectContent>
                {availableTeams.map((team) => (
                  <SelectItem key={team.id} value={team.id}>
                    {team.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleReassignMember}
              disabled={!selectedTargetTeam || loading}
            >
              Reassign Member
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Edit Team Role Dialog */}
      <EditTeamRoleDialog
        open={roleEditMember !== null}
        onOpenChange={(next) => {
          if (!next) setRoleEditMember(null);
        }}
        teamId={team.id}
        memberId={roleEditMember?.id ?? null}
        memberName={roleEditMember?.name ?? ""}
        currentTitle={roleEditMember?.title}
        onUpdated={(title) => {
          const editedId = roleEditMember?.id;
          setMembers((prev) =>
            prev.map((m) => (m.id === editedId ? { ...m, title } : m))
          );
          onTeamUpdated?.();
        }}
      />

      {/* Remove Member Dialog */}
      <AlertDialog open={showRemoveDialog} onOpenChange={setShowRemoveDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove Team Member</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to remove {selectedMember?.name} from this
              team? This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleRemoveMember}
              disabled={loading}
              className="bg-red-600 hover:bg-red-700"
            >
              Remove Member
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Transfer Client Dialog */}
      <Dialog
        open={showTransferClientDialog}
        onOpenChange={(open) => {
          setShowTransferClientDialog(open);
          if (!open) {
            setClientToTransfer(null);
            setTargetTeamForClient("");
          }
        }}
      >
        <DialogContent className="sm:max-w-[460px]">
          <DialogHeader>
            <DialogTitle>Transfer Client</DialogTitle>
            <DialogDescription>
              {clientToTransfer
                ? `Move ${clientToTransfer.name} to another content creation team.`
                : "Select a target team to transfer the client."}
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!targetTeamForClient) {
                toast.error("Please select a target team");
                return;
              }
              handleTransferClient();
            }}
            className="space-y-6"
          >
            <div className="space-y-2">
              <Label htmlFor="transfer-team">Target Team</Label>
              <Select
                value={targetTeamForClient}
                onValueChange={setTargetTeamForClient}
              >
                <SelectTrigger id="transfer-team">
                  <SelectValue placeholder="Select content creation team" />
                </SelectTrigger>
                <SelectContent>
                  {availableTeams
                    .filter(
                      (availableTeam) =>
                        availableTeam.teamTypeId === "content-creation"
                    )
                    .map((availableTeam) => (
                      <SelectItem
                        key={availableTeam.id}
                        value={availableTeam.id}
                      >
                        {availableTeam.name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowTransferClientDialog(false)}
                disabled={loading}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={loading || !targetTeamForClient}>
                {loading ? "Transferring..." : "Transfer Client"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
