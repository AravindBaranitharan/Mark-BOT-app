"use client";

import { useState } from "react";
import { logger } from "@/lib/logger";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Search,
  MoreHorizontal,
  Edit,
  Trash2,
  UserCheck,
  UserX,
  Mail,
  Calendar,
} from "lucide-react";
import { AddMemberDialog } from "./add-member-dialog";
import { EditTeamRoleDialog } from "./edit-team-role-dialog";

interface TeamMember {
  id: string;
  name: string;
  email: string;
  avatar?: string;
  role: "manager" | "member";
  title?: string | null;
  joinedAt?: string;
  isActive: boolean;
  lastActive?: string;
}

interface TeamMembersListProps {
  teamId: string;
  teamName: string;
  members: TeamMember[];
  onMemberUpdated?: () => void;
  onMemberRemoved?: (memberId: string) => void;
  userRole: string;
  /** The signed-in user, to tell whether a Team Manager manages this team */
  currentUserId?: string;
  className?: string;
}

export function TeamMembersList({
  teamId,
  teamName,
  members,
  onMemberUpdated,
  onMemberRemoved,
  userRole,
  currentUserId,
  className = "",
}: TeamMembersListProps) {
  const [searchTerm, setSearchTerm] = useState("");
  const [loading, setLoading] = useState(false);
  const [editingTitleMember, setEditingTitleMember] =
    useState<TeamMember | null>(null);

  // Only Directors and Project Managers can manage members
  const canManageMembers = ["DIRECTOR", "PROJECT_MANAGER"].includes(userRole);
  // Matches MANAGE_TEAM_MEMBERS in src/lib/rbac/config.ts — the API route
  // already permits PROJECT_MANAGER to remove members (FRONT-02: this was
  // previously Director-only here, hiding a button for an action a PM could
  // already perform via a direct API call).
  const canRemoveMembers = canManageMembers;
  // A Team Manager can add members and set their team role, but only on a team
  // they manage (ADD_TEAM_MEMBER); the API enforces the same rule.
  const managesThisTeam =
    userRole === "TEAM_MANAGER" &&
    !!currentUserId &&
    members.some((m) => m.id === currentUserId && m.role === "manager");
  const canAddMembers = canManageMembers || managesThisTeam;

  const filteredMembers = members.filter(
    (member) =>
      member.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      member.email.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const handleRoleChange = async (
    memberId: string,
    newRole: "manager" | "member"
  ) => {
    try {
      setLoading(true);

      const response = await fetch(`/api/teams/${teamId}/members/${memberId}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ role: newRole }),
      });

      const result = await response.json();

      if (result.success) {
        onMemberUpdated?.();
      } else {
        logger.error("Failed to update member role:", result.error);
      }
    } catch (error) {
      logger.error("Update member role error:", error);
    } finally {
      setLoading(false);
    }
  };

  const handleRemoveMember = async (memberId: string) => {
    try {
      setLoading(true);

      const response = await fetch(`/api/teams/${teamId}/members/${memberId}`, {
        method: "DELETE",
      });

      const result = await response.json();

      if (result.success) {
        onMemberRemoved?.(memberId);
      } else {
        logger.error("Failed to remove member:", result.error);
      }
    } catch (error) {
      logger.error("Remove member error:", error);
    } finally {
      setLoading(false);
    }
  };

  const getRoleColor = (role: string) => {
    switch (role) {
      case "manager":
        return "bg-purple-100 text-purple-800";
      case "member":
        return "bg-blue-100 text-blue-800";
      default:
        return "bg-gray-100 text-gray-800";
    }
  };

  const getStatusColor = (isActive: boolean) => {
    return isActive
      ? "bg-green-100 text-green-800"
      : "bg-gray-100 text-gray-800";
  };

  return (
    <Card className={className}>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="flex items-center space-x-2">
              <UserCheck className="h-5 w-5" />
              <span>Team Members</span>
            </CardTitle>
            <CardDescription>Manage members of {teamName}</CardDescription>
          </div>
          {canAddMembers && (
            <AddMemberDialog
              teamId={teamId}
              teamName={teamName}
              canAssignManager={canManageMembers}
              onMemberAdded={onMemberUpdated}
            />
          )}
        </div>
      </CardHeader>

      <CardContent>
        {/* Search and Stats */}
        <div className="flex items-center justify-between mb-6">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search members..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-10"
            />
          </div>
          <div className="flex items-center space-x-4 text-sm text-muted-foreground">
            <span>{filteredMembers.length} members</span>
            <span>{members.filter((m) => m.isActive).length} active</span>
          </div>
        </div>

        {/* Members Table */}
        <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Member</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Team Role</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Joined</TableHead>
                <TableHead className="w-[50px]"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredMembers.map((member) => (
                <TableRow key={member.id}>
                  <TableCell>
                    <div className="flex items-center space-x-3">
                      <Avatar className="h-8 w-8">
                        <AvatarImage src={member.avatar} />
                        <AvatarFallback className="text-xs">
                          {member.name.charAt(0).toUpperCase()}
                        </AvatarFallback>
                      </Avatar>
                      <div>
                        <div className="font-medium">{member.name}</div>
                        <div className="text-sm text-muted-foreground flex items-center">
                          <Mail className="h-3 w-3 mr-1" />
                          {member.email}
                        </div>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant="secondary"
                      className={getRoleColor(member.role)}
                    >
                      {member.role}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    {member.title ? (
                      <span className="text-sm">{member.title}</span>
                    ) : (
                      <span className="text-sm text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant="secondary"
                      className={getStatusColor(member.isActive)}
                    >
                      {member.isActive ? "Active" : "Inactive"}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    {member.joinedAt ? (
                      <div className="text-sm text-muted-foreground flex items-center">
                        <Calendar className="h-3 w-3 mr-1" />
                        {new Date(member.joinedAt).toLocaleDateString()}
                      </div>
                    ) : (
                      <span className="text-sm text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell>
                    {canAddMembers && (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="sm" disabled={loading}>
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          {canManageMembers &&
                            (member.role === "member" ? (
                              <DropdownMenuItem
                                onClick={() =>
                                  handleRoleChange(member.id, "manager")
                                }
                              >
                                <Edit className="h-4 w-4 mr-2" />
                                Make Manager
                              </DropdownMenuItem>
                            ) : (
                              <DropdownMenuItem
                                onClick={() =>
                                  handleRoleChange(member.id, "member")
                                }
                              >
                                <Edit className="h-4 w-4 mr-2" />
                                Make Member
                              </DropdownMenuItem>
                            ))}
                          <DropdownMenuItem
                            onClick={() => setEditingTitleMember(member)}
                          >
                            <Edit className="h-4 w-4 mr-2" />
                            Edit Team Role
                          </DropdownMenuItem>
                          {canRemoveMembers && (
                            <DropdownMenuItem
                              onClick={() => handleRemoveMember(member.id)}
                              className="text-red-600"
                            >
                              <UserX className="h-4 w-4 mr-2" />
                              Remove from Team
                            </DropdownMenuItem>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>

        {filteredMembers.length === 0 && (
          <div className="text-center py-8 text-muted-foreground">
            <UserCheck className="h-8 w-8 mx-auto mb-2 opacity-50" />
            <p>No members found</p>
            {searchTerm && (
              <p className="text-sm">Try adjusting your search terms</p>
            )}
          </div>
        )}

        <EditTeamRoleDialog
          open={editingTitleMember !== null}
          onOpenChange={(next) => {
            if (!next) setEditingTitleMember(null);
          }}
          teamId={teamId}
          memberId={editingTitleMember?.id ?? null}
          memberName={editingTitleMember?.name ?? ""}
          currentTitle={editingTitleMember?.title}
          onUpdated={onMemberUpdated}
        />
      </CardContent>
    </Card>
  );
}
