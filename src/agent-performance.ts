export interface PerformanceObservation {
  responseNonempty: boolean;
  responseBytes: number;
  toolUsed: boolean;
  toolSucceeded: boolean | null;
  researchUsed: boolean;
  researchSucceeded: boolean | null;
  orchestrationUsed: boolean;
  createdAt: string;
}
export interface PerformanceEvaluation {
  score: number;
  passed: boolean;
  failedChecks: string[];
  reviewSource: "owner_review" | "automated_observation";
  createdAt: string;
}
export interface PerformanceRecommendation {
  code: string;
  priority: "low" | "medium" | "high";
  reason: string;
  suggestedAction: string;
}
export interface AgentPerformanceReport {
  generatedAt: string;
  windowDays: number;
  sampleSize: number;
  evaluationSampleSize: number;
  response: { nonemptyRate: number | null; averageBytes: number | null };
  tools: { attempts: number; successRate: number | null };
  research: { attempts: number; successRate: number | null };
  orchestration: { responses: number; share: number | null };
  ownerReviews: { count: number; averageScore: number | null; passRate: number | null };
  recurringFailures: Array<{ check: string; count: number }>;
  recommendations: PerformanceRecommendation[];
  limitations: string[];
}

function rate(successes: number, attempts: number): number | null {
  return attempts ? Math.round((successes / attempts) * 100) : null;
}

/** Produces operational coaching signals only; it never changes prompts, models, settings, or permissions. */
export function buildAgentPerformanceReport(
  observations: PerformanceObservation[],
  evaluations: PerformanceEvaluation[],
  now = new Date(),
  windowDays = 30
): AgentPerformanceReport {
  const days = Math.max(1, Math.min(90, Math.floor(windowDays)));
  const cutoff = now.getTime() - days * 86400000;
  const recentObservations = observations.filter(item => {
    const time = Date.parse(item.createdAt);
    return Number.isFinite(time) && time >= cutoff && time <= now.getTime();
  });
  const recentEvaluations = evaluations.filter(item => {
    const time = Date.parse(item.createdAt);
    return item.reviewSource === "owner_review" && Number.isFinite(time) && time >= cutoff && time <= now.getTime();
  });
  const toolAttempts = recentObservations.filter(item => item.toolUsed);
  const researchAttempts = recentObservations.filter(item => item.researchUsed);
  const nonempty = recentObservations.filter(item => item.responseNonempty).length;
  const avgBytes = recentObservations.length
    ? Math.round(recentObservations.reduce((sum, item) => sum + Math.max(0, item.responseBytes), 0) / recentObservations.length)
    : null;
  const reviewAverage = recentEvaluations.length
    ? Math.round(recentEvaluations.reduce((sum, item) => sum + item.score, 0) / recentEvaluations.length)
    : null;
  const reviewPassRate = recentEvaluations.length
    ? rate(recentEvaluations.filter(item => item.passed).length, recentEvaluations.length)
    : null;
  const orchestrationCount = recentObservations.filter(item => item.orchestrationUsed).length;
  const failureCounts = new Map<string, number>();
  for (const review of recentEvaluations) {
    for (const failure of review.failedChecks) failureCounts.set(failure, (failureCounts.get(failure) || 0) + 1);
  }
  const recurringFailures = [...failureCounts.entries()]
    .filter(([, count]) => count >= 2)
    .map(([check, count]) => ({ check, count }))
    .sort((a, b) => b.count - a.count || a.check.localeCompare(b.check));
  const recommendations: PerformanceRecommendation[] = [];

  if (recentObservations.length >= 3 && nonempty / recentObservations.length < 0.98) {
    recommendations.push({ code: "EMPTY_RESPONSE_RATE", priority: "high", reason: "Some recorded responses were empty.", suggestedAction: "Inspect Worker inference errors and streaming completion handling." });
  }
  if (toolAttempts.length >= 3 && toolAttempts.filter(item => item.toolSucceeded === true).length / toolAttempts.length < 0.8) {
    recommendations.push({ code: "TOOL_RELIABILITY", priority: "medium", reason: "Tool success is below 80% across at least three attempts.", suggestedAction: "Review tool input validation, availability checks, and failure reporting." });
  }
  if (researchAttempts.length >= 3 && researchAttempts.filter(item => item.researchSucceeded === true).length / researchAttempts.length < 0.8) {
    recommendations.push({ code: "RESEARCH_RELIABILITY", priority: "medium", reason: "Research success is below 80% across at least three attempts.", suggestedAction: "Review free-source availability, query selection, and evidence handling." });
  }
  if (recentEvaluations.length >= 3 && (reviewAverage ?? 100) < 85) {
    recommendations.push({ code: "OWNER_REVIEW_QUALITY", priority: "high", reason: "Recent owner-submitted quality reviews average below 85/100.", suggestedAction: "Inspect the failed rubric dimensions and improve the relevant workflow with tests." });
  }
  if (recentObservations.length === 0) {
    recommendations.push({ code: "INSUFFICIENT_TELEMETRY", priority: "low", reason: "No operational observations are available in this time window.", suggestedAction: "Collect more usage metadata before drawing performance conclusions." });
  }

  return {
    generatedAt: now.toISOString(),
    windowDays: days,
    sampleSize: recentObservations.length,
    evaluationSampleSize: recentEvaluations.length,
    response: {
      nonemptyRate: recentObservations.length ? rate(nonempty, recentObservations.length) : null,
      averageBytes: avgBytes
    },
    tools: {
      attempts: toolAttempts.length,
      successRate: toolAttempts.length ? rate(toolAttempts.filter(item => item.toolSucceeded === true).length, toolAttempts.length) : null
    },
    research: {
      attempts: researchAttempts.length,
      successRate: researchAttempts.length ? rate(researchAttempts.filter(item => item.researchSucceeded === true).length, researchAttempts.length) : null
    },
    orchestration: {
      responses: orchestrationCount,
      share: recentObservations.length ? rate(orchestrationCount, recentObservations.length) : null
    },
    ownerReviews: {
      count: recentEvaluations.length,
      averageScore: reviewAverage,
      passRate: reviewPassRate
    },
    recurringFailures,
    recommendations,
    limitations: [
      "These are operational metadata and owner-submitted reviews, not an objective measure of intelligence or factual accuracy.",
      "No prompts, responses, files, credentials, or conversation content are analyzed or stored.",
      "Recommendations are advisory only; no model, prompt, memory, permission, or deployment is changed automatically."
    ]
  };
}
