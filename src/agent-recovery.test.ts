import { describe, expect, it } from "vitest";
import { recoverMissionProgress } from "./agent-recovery";

const now = new Date("2026-12-27T12:00:00.000Z");
const validExpiry = "2026-12-27T13:00:00.000Z";

describe("safe mission recovery", () => {
  it("resumes at the first pending step only with unexpired approval", () => {
    const result = recoverMissionProgress([
      { index: 0, state: "completed" },
      { index: 1, state: "pending" }
    ], "approved", validExpiry, now);
    expect(result.disposition).toBe("ready");
    expect(result.resumableStepIndex).toBe(1);
    expect(result.requiresFreshApproval).toBe(false);
  });

  it("never automatically retries an interrupted step", () => {
    const result = recoverMissionProgress([
      { index: 0, state: "completed" },
      { index: 1, state: "in_progress" },
      { index: 2, state: "pending" }
    ], "approved", validExpiry, now);
    expect(result.disposition).toBe("needs_review");
    expect(result.resumableStepIndex).toBe(1);
    expect(result.requiresFreshApproval).toBe(true);
    expect(result.progress[1].state).toBe("pending");
    expect(result.progress[1].note).toContain("inspect the external result");
  });

  it("accepts an existing mission-level approval when no separate expiry is defined", () => {
    const result = recoverMissionProgress([{ index: 0, state: "pending" }], "approved", null, now);
    expect(result.disposition).toBe("ready");
    expect(result.resumableStepIndex).toBe(0);
  });

  it("blocks missing, denied, expired, and malformed approvals", () => {
    const progress = [{ index: 0, state: "pending" as const }];
    expect(recoverMissionProgress(progress, "pending", null, now).disposition).toBe("blocked");
    expect(recoverMissionProgress(progress, "denied", validExpiry, now).disposition).toBe("blocked");
    expect(recoverMissionProgress(progress, "approved", "2026-12-27T11:59:59.000Z", now).disposition).toBe("blocked");
    expect(recoverMissionProgress(progress, "approved", "not-a-date", now).disposition).toBe("blocked");
  });

  it("recognizes completed missions without requiring another approval", () => {
    const result = recoverMissionProgress([
      { index: 0, state: "completed" },
      { index: 1, state: "skipped" }
    ], "denied", null, now);
    expect(result.disposition).toBe("completed");
    expect(result.resumableStepIndex).toBeNull();
  });

  it("blocks empty or oversized progress snapshots", () => {
    expect(recoverMissionProgress([], "approved", validExpiry, now).disposition).toBe("blocked");
    expect(recoverMissionProgress(Array.from({ length: 21 }, (_, index) => ({ index, state: "pending" as const })), "approved", validExpiry, now).disposition).toBe("blocked");
  });

  it("fails closed on malformed or out-of-order persisted progress before checking completion or approval", () => {
    const malformed = recoverMissionProgress(
      [{ index: 0, state: "skipped" }, { index: 1, state: "completed" }] as never,
      "approved", validExpiry, now
    );
    expect(malformed.disposition).toBe("blocked");
    expect(malformed.requiresFreshApproval).toBe(true);
    expect(malformed.progress).toEqual([]);

    const invalidCompleted = recoverMissionProgress(
      [{ state: "completed" }] as never,
      "denied", null, now
    );
    expect(invalidCompleted.disposition).toBe("blocked");
    expect(invalidCompleted.requiresFreshApproval).toBe(true);
  });
});
