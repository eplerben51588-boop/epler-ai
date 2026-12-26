import { describe, expect, it } from "vitest";
import { deriveMissionStatus, validateMissionProgress } from "./mission-progress";

describe("mission progress", () => {
  it("accepts ordered valid progress and derives running status", () => {
    const progress = validateMissionProgress([
      { index: 0, state: "completed" }, { index: 1, state: "in_progress" }, { index: 2, state: "pending" }
    ], 3);
    expect(progress).not.toBeNull();
    expect(deriveMissionStatus(progress!)).toBe("running");
  });
  it("marks a fully completed or skipped plan complete", () => {
    expect(deriveMissionStatus([
      { index: 0, state: "completed" }, { index: 1, state: "skipped" }
    ])).toBe("completed");
  });
  it("rejects multiple active steps, out-of-order completion, and malformed notes", () => {
    expect(validateMissionProgress([{ index: 0, state: "in_progress" }, { index: 1, state: "in_progress" }], 2)).toBeNull();
    expect(validateMissionProgress([{ index: 0, state: "pending" }, { index: 1, state: "completed" }], 2)).toBeNull();
    expect(validateMissionProgress([{ index: 0, state: "pending" }, { index: 1, state: "in_progress" }], 2)).toBeNull();
    expect(validateMissionProgress([{ index: 0, state: "pending", note: "x".repeat(501) }], 1)).toBeNull();
  });
  it("rejects wrong lengths, indices, and unsupported states", () => {
    expect(validateMissionProgress([], 1)).toBeNull();
    expect(validateMissionProgress([{ index: 1, state: "pending" }], 1)).toBeNull();
    expect(validateMissionProgress([{ index: 0, state: "executed" }], 1)).toBeNull();
  });
});
