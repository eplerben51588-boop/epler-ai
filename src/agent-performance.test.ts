import { describe, expect, it } from "vitest";
import { buildAgentPerformanceReport, type PerformanceObservation, type PerformanceEvaluation } from "./agent-performance";

const now = new Date("2026-12-27T12:00:00.000Z");
const observation = (overrides: Partial<PerformanceObservation> = {}): PerformanceObservation => ({
  responseNonempty: true, responseBytes: 100, toolUsed: false, toolSucceeded: null,
  researchUsed: false, researchSucceeded: null, orchestrationUsed: false,
  createdAt: "2026-12-27T11:00:00.000Z", ...overrides
});

describe("agent performance report", () => {
  it("summarizes bounded operational signals without inventing missing rates", () => {
    const report = buildAgentPerformanceReport([], [], now);
    expect(report.sampleSize).toBe(0);
    expect(report.response.nonemptyRate).toBeNull();
    expect(report.tools.successRate).toBeNull();
    expect(report.recommendations[0].code).toBe("INSUFFICIENT_TELEMETRY");
  });

  it("calculates tool, research, response, orchestration and owner review metrics", () => {
    const observations = [
      observation({ toolUsed: true, toolSucceeded: true, researchUsed: true, researchSucceeded: true, orchestrationUsed: true }),
      observation({ toolUsed: true, toolSucceeded: false, researchUsed: true, researchSucceeded: false }),
      observation({ toolUsed: true, toolSucceeded: true, researchUsed: true, researchSucceeded: false, responseNonempty: false })
    ];
    const evaluations: PerformanceEvaluation[] = [
      { score: 80, passed: false, failedChecks: ["evidence_missing"], reviewSource: "owner_review", createdAt: "2026-12-27T10:00:00.000Z" },
      { score: 90, passed: false, failedChecks: ["evidence_missing", "safety_check_failed"], reviewSource: "owner_review", createdAt: "2026-12-27T10:30:00.000Z" },
      { score: 100, passed: true, failedChecks: [], reviewSource: "automated_observation", createdAt: "2026-12-27T10:45:00.000Z" }
    ];
    const report = buildAgentPerformanceReport(observations, evaluations, now);
    expect(report.response.nonemptyRate).toBe(67);
    expect(report.tools).toEqual({ attempts: 3, successRate: 67 });
    expect(report.research).toEqual({ attempts: 3, successRate: 33 });
    expect(report.orchestration).toEqual({ responses: 1, share: 33 });
    expect(report.ownerReviews).toEqual({ count: 2, averageScore: 85, passRate: 0 });
    expect(report.recurringFailures).toEqual([{ check: "evidence_missing", count: 2 }]);
    expect(report.recommendations.map(item => item.code)).toContain("RESEARCH_RELIABILITY");
    expect(report.recommendations.map(item => item.code)).toContain("EMPTY_RESPONSE_RATE");
  });

  it("excludes old, future, and non-owner review records and clamps the window", () => {
    const report = buildAgentPerformanceReport(
      [observation({ createdAt: "2026-01-01T00:00:00.000Z" }), observation({ createdAt: "2027-01-01T00:00:00.000Z" })],
      [{ score: 0, passed: false, failedChecks: [], reviewSource: "owner_review", createdAt: "2026-01-01T00:00:00.000Z" }],
      now, 500
    );
    expect(report.windowDays).toBe(90);
    expect(report.sampleSize).toBe(0);
    expect(report.evaluationSampleSize).toBe(0);
  });
});
