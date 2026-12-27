import { describe, expect, it } from "vitest";
import { applyMissionAction, hashMissionActionPayload, parseMissionActionPayload } from "./mission-actions";

describe("explicitly approved mission step actions", () => {
  it("accepts only bounded step-state changes", () => {
    expect(parseMissionActionPayload({ stepIndex:0, state:"in_progress" },3)).toEqual({ stepIndex:0, state:"in_progress" });
    expect(parseMissionActionPayload({ stepIndex:3, state:"completed" },3)).toBeNull();
    expect(parseMissionActionPayload({ stepIndex:0, state:"delete_project" },3)).toBeNull();
    expect(parseMissionActionPayload({ stepIndex:0, state:"completed", note:"x".repeat(501) },3)).toBeNull();
  });

  it("prevents advancing a later step before prerequisites complete", () => {
    const action = { stepIndex:1, state:"in_progress" as const };
    expect(applyMissionAction(3,null,action)).toBeNull();
  });

  it("applies a valid step action and preserves earlier progress", () => {
    const first = applyMissionAction(2,null,{ stepIndex:0, state:"completed" });
    expect(first?.[0].state).toBe("completed");
    const next = applyMissionAction(2,first,{ stepIndex:1, state:"in_progress" });
    expect(next?.map(x=>x.state)).toEqual(["completed","in_progress"]);
  });

  it("creates stable payload hashes for the exact approved action", async () => {
    const a = await hashMissionActionPayload({ stepIndex:0, state:"completed", note:"done" }, [{ index:0, state:"pending" }]);
    const b = await hashMissionActionPayload({ stepIndex:0, state:"completed", note:"done" }, [{ index:0, state:"pending" }]);
    const c = await hashMissionActionPayload({ stepIndex:0, state:"skipped", note:"done" }, [{ index:0, state:"pending" }]);
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });
});
