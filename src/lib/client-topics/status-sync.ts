/**
 * A topic's status follows its reels (pure: no database, safe to import from client code).
 *
 * A topic is as far along as its furthest reel: the same stages as the content dashboard
 * (shot, in editing, QC pending, QC passed, completed, delivered, posted). Topics a manager
 * parked (rejected, on hold) are left alone, and so are topics whose reels haven't started.
 */
import { REEL_STAGES, reelStage, type ReelStage, type TrackerReelInput } from "../tracker/progress";

/** Statuses a person set on purpose; the reels never override them. */
export const MANUAL_TOPIC_STATUSES: readonly string[] = ["rejected", "on_hold"];

export interface TopicSyncReel extends TrackerReelInput {
  /** The reel has an uploaded video file */
  hasVideo?: boolean;
  /** The reel's shoot has been completed */
  shootCompleted?: boolean;
}

const RANK: Record<ReelStage, number> = Object.fromEntries(
  REEL_STAGES.map((stage, i) => [stage, i]),
) as Record<ReelStage, number>;

/**
 * The status the topic should have, or null when it should stay as it is.
 * A reel that is merely planned ("shot" by default, with no video and no completed shoot)
 * doesn't move the topic: that stage only counts once there is footage.
 */
export function topicStatusFromReels(
  currentStatus: string,
  reels: readonly TopicSyncReel[],
): ReelStage | null {
  if (MANUAL_TOPIC_STATUSES.includes(currentStatus)) return null;

  let furthest: ReelStage | null = null;
  for (const reel of reels) {
    const stage = reelStage(reel);
    if (stage === "shot" && !reel.hasVideo && !reel.shootCompleted) continue;
    if (furthest === null || RANK[stage] > RANK[furthest]) furthest = stage;
  }
  if (furthest === null || furthest === currentStatus) return null;
  return furthest;
}
