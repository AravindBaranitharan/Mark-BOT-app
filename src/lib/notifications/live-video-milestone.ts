import { prisma } from "@/lib/db";
import { logger } from "@/lib/logger";
import { notifyUsers } from "@/lib/notifications/notify";
import { shootPromptThreshold } from "@/lib/clients/monthly-target";

/**
 * Every client gets a batch of videos each month (15). Once this many of a batch are live,
 * the Project Managers are asked to check the client's availability for the next shoot, so
 * footage is ready before the batch runs out. (Wynza SRD, "Client Tracker Flow".)
 */
export const LIVE_VIDEOS_BEFORE_SHOOT_PROMPT = 6;

/** Posting-record statuses that mean the video is live. */
export const LIVE_POSTING_STATUSES = ["posted", "planned_posted"];

/**
 * Call after a posting record has gone live. When the client's live videos for that batch month
 * reach the threshold, every active Project Manager (or the Directors, if there are none) gets
 * one notification to ask the client for their shoot availability.
 *
 * It fires once per client and batch month: the "sent" marker is claimed with a conditional
 * update, so two posts going live at the same moment can't both send it. Never throws, because
 * it runs inside a request whose real work (marking the post live) has already succeeded.
 */
export async function notifyShootAvailabilityIfDue(
  clientId: string,
  videoMonth: string | null | undefined,
): Promise<{ sent: boolean; live: number }> {
  if (!videoMonth) return { sent: false, live: 0 };

  let claimed = false;
  try {
    const live = await prisma.clientPostingRecord.count({
      where: { clientId, videoMonth, status: { in: LIVE_POSTING_STATUSES } },
    });
    const target = await prisma.client.findUnique({
      where: { id: clientId },
      select: { monthlyVideoTarget: true },
    });
    const threshold = shootPromptThreshold(
      LIVE_VIDEOS_BEFORE_SHOOT_PROMPT,
      target?.monthlyVideoTarget,
    );
    if (live < threshold) return { sent: false, live };

    // The counter row normally exists already; make sure, then claim the "sent" marker
    await prisma.clientPostingMonthCounter.upsert({
      where: { clientId_videoMonth: { clientId, videoMonth } },
      create: { clientId, videoMonth },
      update: {},
    });
    const claim = await prisma.clientPostingMonthCounter.updateMany({
      where: { clientId, videoMonth, shootPromptSentAt: null },
      data: { shootPromptSentAt: new Date() },
    });
    if (claim.count === 0) return { sent: false, live }; // already sent for this batch
    claimed = true;

    const client = await prisma.client.findUnique({
      where: { id: clientId },
      select: { name: true },
    });
    if (!client) throw new Error("client not found");

    let recipients = await prisma.user.findMany({
      where: { role: "PROJECT_MANAGER", isActive: true },
      select: { id: true },
    });
    if (recipients.length === 0) {
      recipients = await prisma.user.findMany({
        where: { role: "DIRECTOR", isActive: true },
        select: { id: true },
      });
    }

    await notifyUsers(
      recipients.map((u) => u.id),
      {
        // No dedicated type exists; this is an action for the PM, so a task-style one fits
        type: "TASK_ASSIGNED",
        title: `Ask ${client.name} for shoot availability`,
        message: `${live} of ${client.name}'s videos for ${videoMonth} are live. Ask ${client.name} for their availability for the next shoot.`,
        link: `/clients/${clientId}`,
      },
    );
    return { sent: true, live };
  } catch (error) {
    logger.error("[live-video-milestone] failed:", error);
    // We claimed the marker but never told anyone: release it so the next post retries
    if (claimed) {
      await prisma.clientPostingMonthCounter
        .updateMany({
          where: { clientId, videoMonth },
          data: { shootPromptSentAt: null },
        })
        .catch(() => {});
    }
    return { sent: false, live: 0 };
  }
}
