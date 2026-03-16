import { Badge } from "@/components/ui/badge";
import { getTeamTypeIconComponent } from "@/lib/icons/team-type-icon";

interface TeamHeaderProps {
  team: {
    name: string;
    description?: string;
    teamType?: {
      id: string;
      name: string;
      color: string;
      icon?: string;
    };
  };
}

export function TeamHeader({ team }: TeamHeaderProps) {
  const TeamIcon = getTeamTypeIconComponent(team.teamType?.icon);
  const cleanDescription = team.description || "";

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-4 mb-2">
        <div className="flex items-center gap-2 sm:gap-3">
          <div
            className="p-2 rounded-lg flex-shrink-0"
            style={{
              backgroundColor: team.teamType?.color
                ? `${team.teamType.color}20`
                : "#6B728020",
            }}
          >
            <TeamIcon
              className="h-6 w-6 sm:h-7 sm:w-7"
              style={{
                color: team.teamType?.color || "#6B7280",
              }}
            />
          </div>
          <h1 className="text-xl sm:text-2xl lg:text-3xl font-bold text-gray-900 dark:text-white">
            <span className="truncate">{team.name}</span>
          </h1>
        </div>
        {/* Empty badge for design consistency - maintains spacing */}
        {team.teamType && (
          <Badge
            className="text-xs sm:text-sm flex-shrink-0 pointer-events-none"
            style={{
              backgroundColor: team.teamType.color,
              color: "white",
              border: "none",
              minWidth: "120px", // Fixed width to maintain layout
            }}
          >
            {/* Empty - badge exists only for spacing */}
          </Badge>
        )}
      </div>
      {cleanDescription && (
        <p className="text-sm sm:text-base text-gray-600 dark:text-gray-300">
          {cleanDescription}
        </p>
      )}
    </div>
  );
}
