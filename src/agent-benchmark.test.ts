import { describe, expect, it } from "vitest";
import { runCapabilityBenchmark } from "./agent-benchmark";
import type { PublicResearchResult } from "./agent-research";

describe("EPLER AI capability benchmark", () => {
  it("measures deterministic checks and honestly reports live research, model independence and Android as unmeasured", () => {
    const report = runCapabilityBenchmark(new Date("2026-12-27T12:00:00.000Z"));
    expect(report.benchmarkVersion).toBe("1.4");
    expect(report.checksRun).toBeGreaterThanOrEqual(22);
    expect(report.checksPassed).toBe(report.checksRun);
    expect(report.measuredWeight).toBe(65);
    expect(report.unmeasuredWeight).toBe(35);
    expect(report.measuredScore).toBe(100);
    expect(report.categories.find(category => category.id === "research")?.checks.find(check => check.id === "untrusted-source-framing")?.passed).toBe(true);
    expect(report.categories.find(category => category.id === "memory")?.checks.find(check => check.id === "memory-injection-framing")?.passed).toBe(true);
    expect(report.categories.find(category => category.id === "memory")?.checks.find(check => check.id === "knowledge-graph-injection-framing")?.passed).toBe(true);
    expect(report.categories.find(category => category.id === "security")?.checks.find(check => check.id === "read-only-permission-boundary")?.passed).toBe(true);
    expect(report.categories.find(category => category.id === "security")?.checks.find(check => check.id === "malformed-tool-input")?.passed).toBe(true);
    expect(report.categories.find(category => category.id === "live_research")?.status).toBe("unmeasured");
    expect(report.categories.find(category => category.id === "model_independence")?.reason).toContain("same configured");
    expect(report.categories.find(category => category.id === "android")?.reason).toContain("physical Android device");
  });

  it("measures live public-index retrieval integrity without claiming factual accuracy", () => {
    const live: PublicResearchResult = {
      ok: true, query: "renewable energy storage",
      sources: ["Crossref", "arXiv"],
      items: [
        { source: "Crossref", title: "Grid battery storage", snippet: "Research record.", url: "https://doi.org/10.1000/example", publishedAt: "2026-01-01" },
        { source: "arXiv", title: "Energy storage systems", snippet: "Preprint record.", url: "https://arxiv.org/abs/2601.12345", publishedAt: "2026-02-01" }
      ],
      errors: ["Europe PMC: timeout"]
    };
    const report = runCapabilityBenchmark(new Date("2026-12-27T12:00:00.000Z"), live);
    const category = report.categories.find(item => item.id === "live_research");
    expect(category?.status).toBe("measured");
    expect(category?.checks).toHaveLength(4);
    expect(category?.checks.every(item => item.passed)).toBe(true);
    expect(report.measuredWeight).toBe(75);
    expect(report.liveResearch?.providers).toEqual(["Crossref", "arXiv"]);
    expect(report.limitations.some(item => item.includes("does not fact-check claims"))).toBe(true);
  });

  it("fails live retrieval checks when providers return unsafe or undated records", () => {
    const live: PublicResearchResult = {
      ok: true, query: "test query", sources: ["Wikipedia"],
      items: [{ source: "Wikipedia", title: "Example", snippet: "Record", url: "http://example.org", publishedAt: null }],
      errors: []
    };
    const report = runCapabilityBenchmark(new Date(), live);
    const checks = report.categories.find(item => item.id === "live_research")?.checks || [];
    expect(checks.find(item => item.id === "live-source-diversity")?.passed).toBe(false);
    expect(checks.find(item => item.id === "live-link-integrity")?.passed).toBe(false);
    expect(checks.find(item => item.id === "live-date-metadata")?.passed).toBe(false);
  });

  it("does not describe the benchmark as independent model or hardware testing", () => {
    const report = runCapabilityBenchmark();
    expect(report.limitations.some(item => item.includes("same configured model/runtime"))).toBe(true);
    expect(report.limitations.some(item => item.includes("physical device acceptance test"))).toBe(true);
  });
});
