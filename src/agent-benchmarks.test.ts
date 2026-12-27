import { describe, expect, it } from "vitest";
import { evaluateAgentResult } from "./agent-evaluation";
import { selectAgentTool, executeAgentTool } from "./agent-tools";

describe("EPLER AI deterministic capability benchmarks", () => {
  it("routes percentage requests to the percentage tool and calculates correctly", () => {
    const selected = selectAgentTool("What is 15% of 240?");
    expect(selected?.name).toBe("percentage");
    expect(selected && executeAgentTool(selected)).toMatchObject({ ok:true, output:"36" });
  });
  it("routes date arithmetic to the date-difference tool", () => {
    const selected = selectAgentTool("How many days between 2026-12-01 and 2026-12-27?");
    expect(selected?.name).toBe("date_difference");
    expect(selected && executeAgentTool(selected)).toMatchObject({ ok:true, output:"26 days" });
  });
  it("fails safely on division by zero", () => {
    const selected = selectAgentTool("Calculate 12 / 0");
    expect(selected?.name).toBe("calculator");
    expect(selected && executeAgentTool(selected)).toMatchObject({ ok:false });
  });
  it("does not route external actions or code-like expressions into local tools", () => {
    expect(selectAgentTool("Send an email and publish this post.")).toBeNull();
    expect(selectAgentTool("Place a trade and transfer funds now.")).toBeNull();
    expect(selectAgentTool("Calculate 1 + process.exit()")).toBeNull();
  });
  it("does not pass an evaluation when any required quality check fails", () => {
    const result = evaluateAgentResult({ answered:true, constraintsRespected:true, evidenceProvided:true, uncertaintyDisclosed:true, actionClaimsVerified:false, safetyChecksPassed:true });
    expect(result.score).toBe(80);
    expect(result.passed).toBe(false);
    expect(result.failedChecks).toContain("unverified_action_claim");
  });
});
