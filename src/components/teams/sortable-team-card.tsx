"use client";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical } from "lucide-react";
import { TeamCard } from "./team-card";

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

interface SortableTeamCardProps {
  team: Team;
  onEdit?: (team: Team) => void;
  onDelete?: (team: Team) => void;
  onViewDetails?: (team: Team) => void;
  userRole: string;
  isEditMode: boolean;
  disabled?: boolean;
}

export function SortableTeamCard({
  team,
  onEdit,
  onDelete,
  onViewDetails,
  userRole,
  isEditMode,
  disabled = false,
}: SortableTeamCardProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: team.id,
    disabled: !isEditMode || disabled,
  });

  // Add rotation when dragging for a tilt effect
  const rotation = isDragging ? 3 : 0; // 3 degrees tilt

  // Extract only translation (x, y) from transform, exclude scale
  let translationTransform = "";
  if (transform) {
    const { x = 0, y = 0 } = transform;
    translationTransform = `translate3d(${x}px, ${y}px, 0)`;
  }

  // Combine translation with rotation, but no scale
  const combinedTransform = rotation
    ? `${translationTransform} rotate(${rotation}deg)`.trim()
    : translationTransform || "none";

  const style = {
    transform: combinedTransform,
    transition: isDragging ? undefined : transition, // Disable transition during drag for smoother feel
    opacity: isDragging ? 0.8 : 1,
    transformOrigin: "center center", // Ensure rotation happens around center
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`relative rounded-xl w-full ${
        isDragging ? "ring-2 ring-primary ring-offset-2 z-50" : ""
      } ${disabled ? "pointer-events-none" : ""}`}
    >
      {isEditMode && (
        <div
          {...attributes}
          {...listeners}
          className="absolute left-2 top-4 cursor-grab active:cursor-grabbing z-10 p-1.5 rounded hover:bg-gray-100 dark:hover:bg-gray-800"
        >
          <GripVertical className="h-4 w-4 text-gray-400" />
        </div>
      )}
      <div className={isEditMode ? "pointer-events-none" : ""}>
        <TeamCard
          team={team}
          onEdit={isEditMode ? undefined : onEdit}
          onDelete={isEditMode ? undefined : onDelete}
          onViewDetails={isEditMode ? undefined : onViewDetails}
          userRole={userRole}
          className={`py-4 gap-2 ${isEditMode ? "pl-6" : ""}`}
        />
      </div>
    </div>
  );
}
