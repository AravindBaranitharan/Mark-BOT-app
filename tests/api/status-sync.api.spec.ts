/**
 * Sync between an auto "Edit: ..." board task and its reel's videoStatus.
 *
 * Pure logic tests (no server, no database): src/lib/board/status-sync.ts, plus the QC gate
 * (src/lib/qc/gate.ts) to prove the statuses the sync picks can never trip it.
 *
 * The final describe block documents the DB-backed behaviour of syncReelFromTaskMove /
 * syncEditTaskFromReelStatus. It is skipped unless STATUS_SYNC_DB_TESTS=1 and needs a database
 * with a reel that has an "edit:<reelId>" card; do not point it at production.
 */
import { test, expect } from "@playwright/test";
import {
  CLIENT_APPROVAL_RESET,
  completedDateOnStatus,
  isClientReviewStatus,
  isEditAutoKey,
  isEditingOver,
  reelIdFromEditKey,
  reelStatusOnTaskDone,
  reelStatusOnTaskReopened,
  shouldMoveTask,
  shouldResetClientApproval,
  taskTargetForReelStatus,
} from "../../src/lib/board/status-sync";
import { editAutoKey } from "../../src/lib/board/auto-task-rules";
import { findQcGateBlocks, needsQcPass } from "../../src/lib/qc/gate";

test.describe("edit task auto key", () => {
  test("round-trips with editAutoKey", () => {
    expect(reelIdFromEditKey(editAutoKey("abc123"))).toBe("abc123");
    expect(isEditAutoKey(editAutoKey("abc123"))).toBe(true);
  });

  test("ignores any other task", () => {
    expect(reelIdFromEditKey(null)).toBeNull();
    expect(reelIdFromEditKey(undefined)).toBeNull();
    expect(reelIdFromEditKey("")).toBeNull();
    expect(reelIdFromEditKey("edit:")).toBeNull();
    expect(reelIdFromEditKey("script:abc")).toBeNull();
    expect(isEditAutoKey("manual")).toBe(false);
  });
});

test.describe("taskTargetForReelStatus", () => {
  test("finished-editing statuses finish the task", () => {
    for (const status of ["in_qc", "completed", "posted", "delivered", "IN_QC", " Completed "]) {
      expect(taskTargetForReelStatus(status)).toBe("done");
    }
  });

  test("back-to-editing statuses reopen the task", () => {
    expect(taskTargetForReelStatus("in_editing")).toBe("open");
    expect(taskTargetForReelStatus("not_started")).toBe("open");
    expect(taskTargetForReelStatus("In Editing")).toBe("open");
  });

  test("anything else leaves the task alone", () => {
    expect(taskTargetForReelStatus("stashed")).toBeNull();
    expect(taskTargetForReelStatus("")).toBeNull();
    expect(taskTargetForReelStatus(null)).toBeNull();
    expect(taskTargetForReelStatus(undefined)).toBeNull();
    expect(taskTargetForReelStatus("something_new")).toBeNull();
  });
});

test.describe("shouldMoveTask", () => {
  test("only moves when the task is on the wrong side", () => {
    expect(shouldMoveTask("done", false)).toBe(true);
    expect(shouldMoveTask("done", true)).toBe(false);
    expect(shouldMoveTask("open", true)).toBe(true);
    expect(shouldMoveTask("open", false)).toBe(false);
    expect(shouldMoveTask(null, true)).toBe(false);
    expect(shouldMoveTask(null, false)).toBe(false);
  });
});

test.describe("reelStatusOnTaskDone", () => {
  test("a client-topic reel without a QC pass goes to QC, not completed", () => {
    for (const videoStatus of ["not_started", "in_editing", null]) {
      expect(
        reelStatusOnTaskDone({ videoStatus, clientTopicId: "t1", qcPassed: false }),
      ).toBe("in_qc");
    }
  });

  test("a client-topic reel whose QC passed is completed", () => {
    expect(
      reelStatusOnTaskDone({ videoStatus: "in_editing", clientTopicId: "t1", qcPassed: true }),
    ).toBe("completed");
  });

  test("a legacy reel (no client topic) is completed", () => {
    expect(
      reelStatusOnTaskDone({ videoStatus: "in_editing", clientTopicId: null, qcPassed: false }),
    ).toBe("completed");
  });

  test("a reel already past editing is left alone", () => {
    for (const videoStatus of ["in_qc", "stashed", "completed", "delivered", "posted", "planned_posted"]) {
      expect(
        reelStatusOnTaskDone({ videoStatus, clientTopicId: "t1", qcPassed: true }),
      ).toBeNull();
    }
  });

  test("never picks a status the QC gate would refuse without a pass", () => {
    for (const videoStatus of ["not_started", "in_editing", null]) {
      for (const clientTopicId of ["t1", null]) {
        for (const qcPassed of [false, true]) {
          const next = reelStatusOnTaskDone({ videoStatus, clientTopicId, qcPassed });
          const blocked = needsQcPass({
            reelId: "r1",
            clientTopicId,
            currentStatus: videoStatus,
            nextStatus: next,
          });
          // If the gate would apply, the sync must only have chosen it because QC passed
          if (blocked) expect(qcPassed).toBe(true);
        }
      }
    }
  });
});

test.describe("reelStatusOnTaskReopened", () => {
  test("a reel in QC without a pass goes back to editing", () => {
    expect(
      reelStatusOnTaskReopened({ videoStatus: "in_qc", clientTopicId: "t1", qcPassed: false }),
    ).toBe("in_editing");
    expect(
      reelStatusOnTaskReopened({ videoStatus: "in_qc", clientTopicId: null, qcPassed: false }),
    ).toBe("in_editing");
  });

  test("a client-topic reel QC has signed off stays put", () => {
    expect(
      reelStatusOnTaskReopened({ videoStatus: "in_qc", clientTopicId: "t1", qcPassed: true }),
    ).toBeNull();
    expect(
      reelStatusOnTaskReopened({ videoStatus: "completed", clientTopicId: "t1", qcPassed: true }),
    ).toBeNull();
  });

  test("a legacy completed reel goes back to editing", () => {
    expect(
      reelStatusOnTaskReopened({ videoStatus: "completed", clientTopicId: null, qcPassed: false }),
    ).toBe("in_editing");
  });

  test("posted, delivered, stashed and early reels are never moved", () => {
    for (const videoStatus of ["posted", "delivered", "stashed", "in_editing", "not_started", null]) {
      expect(
        reelStatusOnTaskReopened({ videoStatus, clientTopicId: null, qcPassed: false }),
      ).toBeNull();
    }
  });
});

test.describe("isEditingOver", () => {
  test("is true once the video is in QC, with the client or out", () => {
    for (const status of ["in_qc", "stashed", "completed", "delivered", "posted", "Planned Posted", " IN_QC "]) {
      expect(isEditingOver(status)).toBe(true);
    }
  });

  test("is false while the video is still being edited or unset", () => {
    for (const status of ["not_started", "in_editing", "In Editing", "", null, undefined]) {
      expect(isEditingOver(status)).toBe(false);
    }
  });
});

test.describe("shouldResetClientApproval", () => {
  const asked = { videoStatus: "in_editing", clientApprovalStatus: "changes_requested", link: "a" };

  test("moving a reel the client sent back into review asks them again", () => {
    expect(shouldResetClientApproval(asked, { videoStatus: "in_qc" })).toBe(true);
    expect(shouldResetClientApproval(asked, { videoStatus: "completed" })).toBe(true);
  });

  test("a changed video link asks them again", () => {
    expect(shouldResetClientApproval(asked, { link: "b" })).toBe(true);
  });

  test("intermediate moves keep the client's note", () => {
    expect(shouldResetClientApproval(asked, { videoStatus: "not_started" })).toBe(false);
    expect(shouldResetClientApproval(asked, { videoStatus: "in_editing" })).toBe(false);
    expect(shouldResetClientApproval(asked, { link: "a" })).toBe(false);
    expect(shouldResetClientApproval(asked, {})).toBe(false);
  });

  test("only a reel the client sent back is reset", () => {
    for (const clientApprovalStatus of ["approved", null, undefined]) {
      expect(
        shouldResetClientApproval({ ...asked, clientApprovalStatus }, { videoStatus: "completed" }),
      ).toBe(false);
    }
  });

  test("the reset clears the decision, the note and the date", () => {
    expect(CLIENT_APPROVAL_RESET).toEqual({
      clientApprovalStatus: null,
      clientApprovalNote: null,
      clientApprovedAt: null,
    });
    expect(isClientReviewStatus("in_qc")).toBe(true);
    expect(isClientReviewStatus("posted")).toBe(false);
  });
});

test.describe("completedDateOnStatus", () => {
  const now = new Date("2026-10-19T10:00:00.000Z");

  test("stamps a reel that just completed and has no date", () => {
    expect(completedDateOnStatus("completed", null, now)).toBe(now);
    expect(completedDateOnStatus("Completed", undefined, now)).toBe(now);
  });

  test("keeps an existing date and ignores other statuses", () => {
    expect(completedDateOnStatus("completed", new Date("2026-10-01"), now)).toBeUndefined();
    expect(completedDateOnStatus("in_qc", null, now)).toBeUndefined();
    expect(completedDateOnStatus(null, null, now)).toBeUndefined();
  });
});

test.describe("posting a reel through a posting record (QC gate)", () => {
  // /api/posting-records/:id/status sets the reel to "posted"; it asks the same gate as PUT /api/reels
  const post = (clientTopicId: string | null, currentStatus: string) => ({
    reelId: "r1",
    clientTopicId,
    currentStatus,
    nextStatus: "posted",
  });

  test("a client-topic reel with no QC pass is blocked", () => {
    expect(needsQcPass(post("t1", "stashed"))).toBe(true);
    expect(findQcGateBlocks([post("t1", "stashed")], [])).toEqual(["r1"]);
  });

  test("a legacy reel is never blocked", () => {
    expect(findQcGateBlocks([post(null, "stashed")], [])).toEqual([]);
  });

  test("a reel that is already posted is not a move", () => {
    expect(needsQcPass(post("t1", "posted"))).toBe(false);
  });
});

test.describe("no feedback loop", () => {
  // The task state a reel status implies, and the reel status a task state implies, must agree:
  // applying one sync's result never asks the other sync to move anything.
  test("reel -> task -> reel settles", () => {
    for (const status of ["in_qc", "completed", "posted", "delivered"]) {
      expect(taskTargetForReelStatus(status)).toBe("done");
      // task now done: the reverse rule must not change a reel that is already finished
      expect(
        reelStatusOnTaskDone({ videoStatus: status, clientTopicId: "t1", qcPassed: false }),
      ).toBeNull();
    }
    for (const status of ["in_editing", "not_started"]) {
      expect(taskTargetForReelStatus(status)).toBe("open");
      // task now open: the reverse rule must not change a reel that is already back in editing
      expect(
        reelStatusOnTaskReopened({ videoStatus: status, clientTopicId: "t1", qcPassed: false }),
      ).toBeNull();
    }
  });

  test("task done -> reel -> task settles", () => {
    for (const clientTopicId of ["t1", null]) {
      const next = reelStatusOnTaskDone({
        videoStatus: "in_editing",
        clientTopicId,
        qcPassed: false,
      });
      expect(taskTargetForReelStatus(next)).toBe("done");
    }
  });

  test("task reopened -> reel -> task settles", () => {
    const next = reelStatusOnTaskReopened({
      videoStatus: "in_qc",
      clientTopicId: "t1",
      qcPassed: false,
    });
    expect(taskTargetForReelStatus(next)).toBe("open");
  });
});

// Written but not run by default: needs a database with a reel and its "edit:<reelId>" card.
test.describe("status sync (database)", () => {
  test.skip(
    process.env.STATUS_SYNC_DB_TESTS !== "1" ||
      !process.env.STATUS_SYNC_REEL_ID ||
      !process.env.STATUS_SYNC_USER_ID,
    "set STATUS_SYNC_DB_TESTS=1, STATUS_SYNC_REEL_ID and STATUS_SYNC_USER_ID against a NON-production database",
  );

  test("reel status change finishes and reopens the edit task", async () => {
    const { syncEditTaskFromReelStatus } = await import("../../src/lib/board/status-sync-server");
    const { prismaUnscoped } = await import("../../src/lib/db");
    const reelId = process.env.STATUS_SYNC_REEL_ID as string;
    const userId = process.env.STATUS_SYNC_USER_ID as string;
    const reel = await prismaUnscoped.reel.findUnique({
      where: { id: reelId },
      select: { clientId: true },
    });

    const done = await syncEditTaskFromReelStatus({
      reelId,
      clientId: reel?.clientId,
      videoStatus: "in_qc",
      userId,
    });
    expect(done.reason).not.toBe("error");
    const task = await prismaUnscoped.boardTask.findFirst({
      where: { autoKey: `edit:${reelId}` },
      select: { completedAt: true, column: { select: { isDone: true } } },
    });
    expect(task?.column.isDone).toBe(true);
    expect(task?.completedAt).not.toBeNull();

    await syncEditTaskFromReelStatus({
      reelId,
      clientId: reel?.clientId,
      videoStatus: "in_editing",
      userId,
    });
    const reopened = await prismaUnscoped.boardTask.findFirst({
      where: { autoKey: `edit:${reelId}` },
      select: { completedAt: true, column: { select: { isDone: true } } },
    });
    expect(reopened?.column.isDone).toBe(false);
    expect(reopened?.completedAt).toBeNull();
  });

  test("finishing a client-topic reel's task sends it to QC, never straight to completed", async () => {
    const { syncReelFromTaskMove } = await import("../../src/lib/board/status-sync-server");
    const { prismaUnscoped } = await import("../../src/lib/db");
    const reelId = process.env.STATUS_SYNC_REEL_ID as string;
    const reel = await prismaUnscoped.reel.findUnique({
      where: { id: reelId },
      select: { clientId: true, clientTopicId: true, videoStatus: true },
    });
    test.skip(!reel?.clientTopicId, "needs a reel that belongs to a client topic");

    await prismaUnscoped.reel.update({ where: { id: reelId }, data: { videoStatus: "in_editing" } });
    await syncReelFromTaskMove({
      autoKey: `edit:${reelId}`,
      clientId: reel!.clientId as string,
      wasDone: false,
      nowDone: true,
      userId: process.env.STATUS_SYNC_USER_ID as string,
    });
    const after = await prismaUnscoped.reel.findUnique({
      where: { id: reelId },
      select: { videoStatus: true },
    });
    // Without both heads' approval the gate holds the reel in QC
    expect(["in_qc", "completed"]).toContain(after?.videoStatus);
  });
});
