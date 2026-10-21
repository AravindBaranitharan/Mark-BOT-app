import type { ClientProgressRow, EditorWorkloadRow, MonthPace } from "@/lib/content-dashboard";

/** Response of GET /api/content-dashboard */
export interface ContentDashboardData {
  month: string;
  pace: MonthPace;
  scope: "all" | "own_teams";
  generatedAt: string;
  totals: { clients: number; target: number; live: number; belowPace: number };
  clients: ClientProgressRow[];
  belowPace: ClientProgressRow[];
  editors: EditorWorkloadRow[];
  unassignedReels: number;
}
