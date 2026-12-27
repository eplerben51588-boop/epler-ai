import { describe, expect, it } from "vitest";
import { canDecideMissionApproval, hashMissionApprovalScope, matchesMissionApprovalScope, parseMissionApprovalDecision } from "./mission-approval";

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

  it("binds approval to stable, exact JSON scope and rejects changed scope", async () => {
    const scope = { ownerId:"owner-1", missionId:"mission-1", plan:{ title:"Deploy", steps:["test","review"] }, limits:{ maxActions:2 } };
    const reordered = { limits:{ maxActions:2 }, plan:{ steps:["test","review"], title:"Deploy" }, missionId:"mission-1", ownerId:"owner-1" };
    const digest = await hashMissionApprovalScope(scope);
    expect(digest).toMatch(/^[a-f0-9]{64}$/);
    expect(await matchesMissionApprovalScope(digest, reordered)).toBe(true);
    expect(await matchesMissionApprovalScope(digest, { ...scope, limits:{ maxActions:3 } })).toBe(false);
    expect(await matchesMissionApprovalScope("invalid", scope)).toBe(false);
  });

  it("rejects non-JSON and cyclic approval scopes", async () => {
    expect(await hashMissionApprovalScope({ ownerId:undefined })).toBeNull();
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    expect(await hashMissionApprovalScope(cyclic)).toBeNull();
  });

  it("allows a decision only once while a saved draft is pending", () => {
    expect(canDecideMissionApproval("draft", "pending")).toBe(true);
    expect(canDecideMissionApproval("queued", "pending")).toBe(false);
    expect(canDecideMissionApproval("running", "pending")).toBe(false);
    expect(canDecideMissionApproval("draft", "approved")).toBe(false);
    expect(canDecideMissionApproval("draft", "denied")).toBe(false);
  });
});
