import { describe, expect, it } from "vitest";
import { canDecideMissionApproval, parseMissionApprovalDecision } from "./mission-approval";

describe("Mission Commander approval decisions", () => {
  it("accepts only explicit approved or denied decisions", () => {
    expect(parseMissionApprovalDecision({ decision: "approved" })).toBe("approved");
    expect(parseMissionApprovalDecision({ decision: "denied" })).toBe("denied");
  });

  it("rejects malformed, missing, and unexpected decisions", () => {
    for (const value of [null, undefined, [], "approved", {}, { decision: "yes" }, { decision: true }]) {
      expect(parseMissionApprovalDecision(value)).toBeNull();
    }
  });

  it("allows a decision only once while a saved draft is pending", () => {
    expect(canDecideMissionApproval("draft", "pending")).toBe(true);
    expect(canDecideMissionApproval("queued", "pending")).toBe(false);
    expect(canDecideMissionApproval("running", "pending")).toBe(false);
    expect(canDecideMissionApproval("draft", "approved")).toBe(false);
    expect(canDecideMissionApproval("draft", "denied")).toBe(false);
  });
});
