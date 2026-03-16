/**
 * Generate a URL-friendly slug from a team name
 * @param name - Team name (e.g., "Alpha Team", "Beta Squad")
 * @returns URL-friendly slug (e.g., "alpha-team", "beta-squad")
 *
 * Examples:
 * - "Alpha Team" → "alpha-team"
 * - "Beta" → "beta"
 * - "Content Creation Team #1" → "content-creation-team-1"
 */
export function generateTeamSlug(name: string): string {
  if (!name) return "";

  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-") // Replace non-alphanumeric with hyphens
    .replace(/^-+|-+$/g, ""); // Remove leading/trailing hyphens
}

/**
 * Get team route - uses slug for better UX, falls back to ID
 *
 * Strategy:
 * - Teams with showInSidebar: use slug-based routes (e.g., "/teams/alpha")
 * - Other teams: use ID-based routes (e.g., "/teams/clx123abc")
 * - Special teams: use predefined routes (e.g., social media marketing)
 *
 * @param team - Team object with id, name, and optionally showInSidebar
 * @returns Route path (e.g., "/teams/alpha" or "/teams/clx123abc")
 */
export function getTeamRoute(team: {
  id: string;
  name: string;
  showInSidebar?: boolean;
}): string {
  // For teams shown in sidebar, use slug-based route for better UX
  // This provides human-readable URLs like /teams/alpha instead of /teams/clx123abc
  if (team.showInSidebar && team.name) {
    const slug = generateTeamSlug(team.name);
    return `/teams/${slug}`;
  }

  // For other teams, use ID for backwards compatibility
  return `/teams/${team.id}`;
}

/**
 * Resolve team from URL parameter (slug or ID)
 * Tries to find team by slug first, then falls back to ID lookup
 * @param identifier - URL parameter (could be slug like "alpha" or ID like "clx123abc")
 * @param teams - Array of teams to search through
 * @returns Team object if found, null otherwise
 */
export function resolveTeamFromUrl(
  identifier: string,
  teams: Array<{ id: string; name: string; showInSidebar?: boolean }>
): { id: string; name: string; showInSidebar?: boolean } | null {
  // First, try to find by ID (for backward compatibility)
  const byId = teams.find((team) => team.id === identifier);
  if (byId) return byId;

  // Then, try to find by slug
  const bySlug = teams.find((team) => {
    if (!team.name) return false;
    const slug = generateTeamSlug(team.name);
    return slug === identifier;
  });

  return bySlug || null;
}
