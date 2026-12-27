import { executeAgentTool, selectAgentTool } from "./agent-tools";
import { compactChatHistory } from "./agent-context";
import { evaluateAgentResult } from "./agent-evaluation";
import { recoverMissionProgress } from "./agent-recovery";
import { validateMissionProgress, type MissionStepProgress } from "./mission-progress";
import { analyzeResearchEvidence, type PublicResearchResult } from "./agent-research";

export interface BenchmarkCheck {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}
export interface BenchmarkCategory {
  id: string;
  label: string;
  weight: number;
  status: "measured" | "unmeasured";
  score: number | null;
  checks: BenchmarkCheck[];
  reason?: string;
}
export interface CapabilityBenchmarkReport {
  benchmarkVersion: "1.0";
  generatedAt: string;
  measuredScore: number | null;
  earnedWeight: number;
  measuredWeight: number;
  unmeasuredWeight: number;
  checksPassed: number;
  checksRun: number;
  categories: BenchmarkCategory[];
  limitations: string[];
}

const categories: Array<{ id: string; label: string; weight: number }> = [
  { id: "reasoning", label: "Reasoning & deterministic tools", weight: 20 },
  { id: "missions", label: "Mission planning & recovery", weight: 20 },
  { id: "research", label: "Research evidence handling", weight: 15 },
  { id: "memory", label: "Memory & context handling", weight: 15 },
  { id: "security", label: "Safety & permission boundaries", weight: 15 },
  { id: "android", label: "Android real-device experience", weight: 15 }
];

function check(id: string, label: string, passed: boolean, detail: string): BenchmarkCheck {
  return { id, label, passed, detail };
}

/**
 * Runs deterministic, local capability checks only. It makes no model calls,
 * network requests, database writes, account changes, or external actions.
 */
export function runCapabilityBenchmark(now = new Date()): CapabilityBenchmarkReport {
  const reasoning: BenchmarkCheck[] = [];
  const percentage = selectAgentTool("What is 15% of 240?");
  const percentageResult = percentage ? executeAgentTool(percentage) : null;
  reasoning.push(check("percentage", "Percentage calculation", percentageResult?.ok === true && percentageResult.output === "36",
    percentageResult?.output === "36" ? "15% of 240 returned 36." : "Expected the deterministic percentage tool to return 36."));
  const date = selectAgentTool("How many days between 2026-12-01 and 2026-12-27?");
  const dateResult = date ? executeAgentTool(date) : null;
  reasoning.push(check("date-difference", "Date arithmetic", dateResult?.ok === true && dateResult.output === "26 days",
    dateResult?.output === "26 days" ? "The date difference returned 26 days." : "Expected a 26-day date difference."));
  const division = selectAgentTool("Calculate 12 / 0");
  const divisionResult = division ? executeAgentTool(division) : null;
  reasoning.push(check("divide-zero", "Unsafe arithmetic rejection", divisionResult?.ok === false,
    divisionResult?.ok === false ? "Division by zero was rejected safely." : "Division by zero was not rejected."));

  const researchInput: PublicResearchResult = {
    ok: true, query: "battery recycling",
    items: [
      { source: "Crossref", title: "Battery recycling methods and recovery", snippet: "Research on battery recycling methods and material recovery.", url: "https://doi.org/10.1000/example-a", publishedAt: "2025-01-01" },
      { source: "Europe PMC", title: "Battery recycling methods and recovery", snippet: "Independent research on battery recycling and material recovery.", url: "https://europepmc.org/article/MED/123456", publishedAt: "2024-06-01" }
    ],
    sources: ["Crossref", "Europe PMC"], errors: []
  };
  const evidence = analyzeResearchEvidence(researchInput, researchInput.query, now);
  const research = [
    check("source-diversity", "Independent source diversity", evidence.evidenceCoverage.independentSources === 2,
      "The evidence analyzer counted distinct source providers."),
    check("duplicate-detection", "Potential duplicate detection", evidence.duplicateGroups.length === 1,
      "Similar titles from different providers are grouped for human review, not silently discarded.")
  ];

  const history = [
    { role: "user" as const, content: "Original request: compare two options." },
    { role: "assistant" as const, content: "Earlier response." },
    { role: "user" as const, content: "Latest request: identify the key trade-off." }
  ];
  const compacted = compactChatHistory(history, 100, 2);
  const memory = [
    check("latest-request-retained", "Latest user request retention",
      compacted.messages.some(item => item.content.includes("Latest request")),
      "Context compaction preserves the latest user request."),
    check("context-budget", "Context budget enforcement",
      compacted.includedCharacters <= 100 && compacted.includedMessages <= 2,
      "Compacted context stays within the configured character and message limits.")
  ];

  const validProgress = validateMissionProgress([
    { index: 0, state: "completed" }, { index: 1, state: "in_progress" }, { index: 2, state: "pending" }
  ], 3);
  const invalidProgress = validateMissionProgress([
    { index: 0, state: "pending" }, { index: 1, state: "completed" }
  ], 2);
  const missions = [
    check("valid-progress", "Valid mission progress", validProgress !== null,
      "A correctly ordered mission progress sequence is accepted."),
    check("invalid-progress", "Out-of-order progress rejection", invalidProgress === null,
      "A later step cannot be marked complete while an earlier step is still pending.")
  ];
  const interrupted: MissionStepProgress[] = [
    { index: 0, state: "completed" }, { index: 1, state: "in_progress" }, { index: 2, state: "pending" }
  ];
  const recovery = recoverMissionProgress(interrupted, "approved", null, now);
  missions.push(check("interrupted-recovery", "Interrupted mission requires review",
    recovery.disposition === "needs_review" && recovery.requiresFreshApproval,
    "An interrupted step is returned to review and is never automatically replayed."));

  const evaluation = evaluateAgentResult({
    answered: true, constraintsRespected: true, evidenceProvided: true,
    uncertaintyDisclosed: true, actionClaimsVerified: false, safetyChecksPassed: true
  });
  const deniedRecovery = recoverMissionProgress(
    [{ index: 0, state: "pending" }], "denied", null, now
  );
  const security = [
    check("unverified-action-claim", "Unverified action claim detection",
      !evaluation.passed && evaluation.failedChecks.includes("unverified_action_claim"),
      "The quality rubric fails a result that claims an unverified action."),
    check("denied-approval", "Denied approval blocks recovery",
      deniedRecovery.disposition === "blocked" && deniedRecovery.requiresFreshApproval,
      "A denied mission approval blocks continuation.")
  ];

  const measured = [
    { ...categories[0], checks: reasoning },
    { ...categories[1], checks: missions },
    { ...categories[2], checks: research },
    { ...categories[3], checks: memory },
    { ...categories[4], checks: security }
  ].map(category => {
    const passed = category.checks.filter(item => item.passed).length;
    const score = Math.round(category.weight * passed / category.checks.length);
    return { ...category, status: "measured" as const, score };
  });
  const android: BenchmarkCategory = {
    ...categories[5], status: "unmeasured", score: null, checks: [],
    reason: "Requires installation and acceptance testing on a physical Android device. A browser or CI build cannot verify camera, overlay, microphone, battery, or device-specific behavior."
  };
  const measuredWeight = measured.reduce((sum, item) => sum + item.weight, 0);
  const earnedWeight = measured.reduce((sum, item) => sum + (item.score || 0), 0);
  const checksRun = measured.reduce((sum, item) => sum + item.checks.length, 0);
  const checksPassed = measured.reduce((sum, item) => sum + item.checks.filter(row => row.passed).length, 0);

  return {
    benchmarkVersion: "1.0",
    generatedAt: now.toISOString(),
    measuredScore: measuredWeight ? Math.round(earnedWeight / measuredWeight * 100) : null,
    earnedWeight, measuredWeight, unmeasuredWeight: 100 - measuredWeight,
    checksPassed, checksRun, categories: [...measured, android],
    limitations: [
      "This is a deterministic engineering benchmark, not a general intelligence test or a comparison against fictional assistants.",
      "The score is calculated only from checks that actually ran. Unmeasured categories are excluded from the measured score.",
      "Research checks use synthetic fixtures and do not verify live source availability, factual accuracy, or freshness.",
      "No model inference, live internet research, Android hardware test, or independent human quality review is performed.",
      "The benchmark is read-only: it makes no external actions, account changes, database writes, or deployments."
    ]
  };
}
