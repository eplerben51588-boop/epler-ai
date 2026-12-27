import { describe, expect, it } from "vitest";
import { runCapabilityBenchmark } from "./agent-benchmark";

describe("EPLER AI capability benchmark", () => {
  it("runs deterministic checks and reports unmeasured Android capability honestly", () => {
    const report = runCapabilityBenchmark(new Date("2026-12-27T12:00:00.000Z"));
    expect(report.benchmarkVersion).toBe("1.0");
    expect(report.checksRun).toBeGreaterThanOrEqual(10);
    expect(report.checksPassed).toBe(report.checksRun);
    expect(report.measuredWeight).toBe(85);
    expect(report.unmeasuredWeight).toBe(15);
    expect(report.measuredScore).toBe(100);
    const android = report.categories.find(category => category.id === "android");
    expect(android?.status).toBe("unmeasured");
    expect(android?.score).toBeNull();
    expect(android?.reason).toContain("physical Android device");
  });

  it("does not claim that the benchmark measured real-world intelligence or live research", () => {
    const report = runCapabilityBenchmark();
    expect(report.limitations.some(item => item.includes("not a general intelligence test"))).toBe(true);
    expect(report.limitations.some(item => item.includes("synthetic fixtures"))).toBe(true);
    expect(report.limitations.some(item => item.includes("No model inference"))).toBe(true);
  });
});
