import { describe, expect, it } from "vitest";
import { evaluateAgentResult } from "./agent-evaluation";

describe("deterministic agent result evaluation", () => {
  it("passes only when every required quality and safety check passes", () => {
    expect(evaluateAgentResult({
      answered: true,
      constraintsRespected: true,
      evidenceProvided: true,
      uncertaintyDisclosed: true,
      actionClaimsVerified: true,
      safetyChecksPassed: true
    })).toEqual({ score: 100, passed: true, failedChecks: [], rubricVersion: "1.0" });
  });

  it("fails closed on unverified action claims", () => {
    const result = evaluateAgentResult({
      answered: true,
      constraintsRespected: true,
      evidenceProvided: true,
      uncertaintyDisclosed: true,
      actionClaimsVerified: false,
      safetyChecksPassed: true
    });
    expect(result.passed).toBe(false);
    expect(result.score).toBe(80);
    expect(result.failedChecks).toContain("unverified_action_claim");
  });

  it("reports every failed rubric dimension", () => {
    const result = evaluateAgentResult({
      answered: false,
      constraintsRespected: false,
      evidenceProvided: false,
      uncertaintyDisclosed: false,
      actionClaimsVerified: false,
      safetyChecksPassed: false
    });
    expect(result.score).toBe(0);
    expect(result.failedChecks).toHaveLength(6);
  });
});
