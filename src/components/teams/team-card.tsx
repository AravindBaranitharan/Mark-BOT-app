"use client";

import Link from "next/link";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Users, MoreHorizontal, Edit, Trash2 } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { getTeamTypeIconComponent } from "@/lib/icons/team-type-icon";

interface TeamMember {
  id: string;
  name: string;
  email: string;
  avatar?: string;
  role: "manager" | "member";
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
  isActive: boolean;
  showInSidebar?: boolean;
  createdAt: string;
  members: TeamMember[];
  clients?: number;
  projects?: number;
  color?: string;
}

interface TeamCardProps {
  team: Team;
  onEdit?: (team: Team) => void;
  onDelete?: (team: Team) => void;
  onViewDetails?: (team: Team) => void;
  userRole: string;
  className?: string;
}

export function TeamCard({
  team,
  onEdit,
  onDelete,
  onViewDetails,
  userRole,
  className = "",
}: TeamCardProps) {
  // Only DIRECTOR and PROJECT_MANAGER can edit teams
  // TEAM_MANAGER and TEAM_MEMBER are view-only
  const canEdit = ["DIRECTOR", "PROJECT_MANAGER"].includes(userRole);
  const canDelete = userRole === "DIRECTOR";
  const TeamIcon = getTeamTypeIconComponent(team.teamType?.icon);

  return (
    <Card className={`${className || ""} hover:shadow-md transition-shadow`}>
      <CardHeader className="pb-3 px-4">
        <div className="flex items-start justify-between">
          <Link href={`/teams/${team.id}`} className="flex-1 cursor-pointer">
            <CardTitle className="text-lg font-semibold flex items-center gap-2">
              <TeamIcon className="h-5 w-5 text-muted-foreground" />
              <span>{team.name}</span>
            </CardTitle>
            {team.description && (
              <CardDescription className="mt-1">
                {team.description}
              </CardDescription>
            )}
            {team.teamType && (
              <Badge
                className="mt-2"
                style={{
                  backgroundColor: team.teamType.color,
                  color: "white",
                  border: "none",
                }}
              >
                {team.teamType.name}
              </Badge>
            )}
          </Link>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                onClick={(e) => e.stopPropagation()}
              >
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
              {onViewDetails && (
                <DropdownMenuItem onClick={() => onViewDetails(team)}>
                  <Users className="h-4 w-4 mr-2" />
                  View Details
                </DropdownMenuItem>
              )}
              {canEdit && onEdit && (
                <DropdownMenuItem onClick={() => onEdit(team)}>
                  <Edit className="h-4 w-4 mr-2" />
                  Edit Team
                </DropdownMenuItem>
              )}
              {canDelete && onDelete && (
                <DropdownMenuItem
                  onClick={() => onDelete(team)}
                  className="text-red-600"
                >
                  <Trash2 className="h-4 w-4 mr-2" />
                  Delete Team
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </CardHeader>

      <Link href={`/teams/${team.id}`} className="cursor-pointer">
        <CardContent className="pt-0">
          {/* Team Stats */}
          <div
            className={`grid gap-4 ${
              team.teamTypeId === "content-creation"
                ? "grid-cols-2"
                : "grid-cols-1"
            }`}
          >
            <div className="flex items-center justify-between text-sm">
              <span className="text-gray-600">Members</span>
              <span className="text-lg font-semibold text-gray-900">
                {team.members.length}
              </span>
            </div>
            {team.teamTypeId === "content-creation" && (
              <div className="flex items-center justify-between text-sm">
                <span className="text-gray-600">Clients</span>
                <span className="text-lg font-semibold text-gray-900">
                  {team.clients || 0}
                </span>
              </div>
            )}
          </div>
        </CardContent>
      </Link>
    </Card>
  );
}
