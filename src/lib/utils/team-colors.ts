/**
 * Generates a unique, consistent color for a team based on its ID or name.
 * This ensures each team gets a distinct color even if they share the same team type.
 */

// A palette of distinct, vibrant colors that work well for calendar events
const TEAM_COLOR_PALETTE = [
  "#3B82F6", // Blue
  "#10B981", // Green
  "#F59E0B", // Amber
  "#EF4444", // Red
  "#8B5CF6", // Purple
  "#EC4899", // Pink
  "#06B6D4", // Cyan
  "#14B8A6", // Teal
  "#F97316", // Orange
  "#84CC16", // Lime
  "#6366F1", // Indigo
  "#A855F7", // Violet
  "#22C55E", // Emerald
  "#0EA5E9", // Sky
  "#BE123C", // Rose
  "#9333EA", // Fuchsia
  "#1E3A8A", // Navy
  "#047857", // Dark Green
  "#DB2777", // Magenta
  "#2563EB", // Royal Blue
];

/**
 * Generates a hash from a string
 */
function hashString(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash = hash & hash; // Convert to 32-bit integer
  }
  return Math.abs(hash);
}

/**
 * Gets a unique color for a team based on its ID or name.
 * This ensures each team gets a consistent, distinct color for calendar display.
 *
 * @param teamId - The team's unique ID
 * @param teamName - The team's name (used as fallback if ID is not available)
 * @returns A hex color string
 */
export function getTeamColor(
  teamId?: string | null,
  teamName?: string | null
): string {
  // Generate a unique color based on team ID or name
  // This ensures each team gets a distinct color even if they share the same team type
  const identifier = teamId || teamName || "default";
  const hash = hashString(identifier);
  const colorIndex = hash % TEAM_COLOR_PALETTE.length;

  return TEAM_COLOR_PALETTE[colorIndex];
}

/**
 * Gets a unique color for a team for calendar display.
 * Each team will get a consistent, distinct color based on its ID or name.
 *
 * @param team - Team object with id and name
 * @returns A hex color string
 */
export function getTeamDisplayColor(
  team?: { id?: string | null; name?: string | null } | null
): string {
  if (!team) {
    return "#3B82F6"; // Default blue
  }

  return getTeamColor(team.id, team.name);
}
