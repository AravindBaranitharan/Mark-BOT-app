/**
 * Per-client rows of the PM / team-head content dashboard (pure: no database).
 * The stage maths is src/lib/tracker/progress.ts; this only adds pace on top.
 */
import {
  buildTracker,
  type StageCounts,
  type TrackerReelInput,
} from "../tracker/progress";
import { expectedLive, type MonthPace } from "./pace";

export interface DashboardClientInput {
  id: string;
  name: string;
  teamId: string | null;
  teamName: string | null;
  monthlyVideoTarget: number | null | undefined;
}

export interface ClientProgressRow {
  clientId: string;
  name: string;
  teamId: string | null;
  teamName: string | null;
  target: number;
  live: number;
  remaining: number;
  percentLive: number;
  /** Videos that should be live by now at an even pace */
  expected: number;
  /** live < expected */
  belowPace: boolean;
  /** expected - live, never below 0 */
  shortfall: number;
  reelTotal: number;
  /** Reels whose furthest stage is exactly this one */
  stages: StageCounts;
  /** The month's topics by their status (they follow their reels' furthest stage) */
  topics: { total: number; byStatus: Record<string, number> };
}

export function buildClientRow(input: {
  month: string;
  pace: Pick<MonthPace, "dayOfMonth" | "daysInMonth">;
  client: DashboardClientInput;
  /** Reels of the client's topics for the month */
  reels: readonly TrackerReelInput[];
  liveCount: number;
  /** ClientTopic.status counts for the month */
  topicStatusCounts?: Record<string, number>;
}): ClientProgressRow {
  const { client } = input;
  const tracker = buildTracker({
    month: input.month,
    target: client.monthlyVideoTarget,
    topics: [], // the dashboard only needs reels and the live count
    reels: input.reels,
    liveCount: input.liveCount,
    shootPromptThreshold: Number.MAX_SAFE_INTEGER,
  });
  const expected = expectedLive(tracker.target, input.pace);
  return {
    clientId: client.id,
    name: client.name,
    teamId: client.teamId,
    teamName: client.teamName,
    target: tracker.target,
    live: tracker.live,
    remaining: tracker.remaining,
    percentLive: tracker.percentLive,
    expected,
    belowPace: tracker.live < expected,
    shortfall: Math.max(0, expected - tracker.live),
    reelTotal: tracker.reels.total,
    stages: tracker.reels.current,
    topics: {
      total: Object.values(input.topicStatusCounts ?? {}).reduce((sum, n) => sum + n, 0),
      byStatus: input.topicStatusCounts ?? {},
    },
  };
}

/** Clients that are behind an even pace, the furthest behind first (ties by name). */
export function clientsBelowPace(rows: readonly ClientProgressRow[]): ClientProgressRow[] {
  return rows
    .filter((r) => r.belowPace)
    .sort((a, b) => b.shortfall - a.shortfall || a.name.localeCompare(b.name));
}

/** Worst-off first for the main table: below pace, then by percent live, then name. */
export function sortClientRows(rows: readonly ClientProgressRow[]): ClientProgressRow[] {
  return [...rows].sort(
    (a, b) =>
      Number(b.belowPace) - Number(a.belowPace) ||
      b.shortfall - a.shortfall ||
      a.percentLive - b.percentLive ||
      a.name.localeCompare(b.name),
  );
}
