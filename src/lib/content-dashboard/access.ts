/** Who may open the content dashboard and which clients they see (pure: no database). */

export type DashboardScope = "all" | "own_teams";

/**
 * Directors and Project Managers see every client; a Team Manager sees the clients of the
 * teams they belong to. Everyone else (members, accountants, client portal users, ...) has
 * no dashboard, which matches the route list in src/lib/rbac/config.ts.
 */
export function dashboardScopeForRole(role: string | null | undefined): DashboardScope | null {
  if (role === "DIRECTOR" || role === "PROJECT_MANAGER") return "all";
  if (role === "TEAM_MANAGER") return "own_teams";
  return null;
}
