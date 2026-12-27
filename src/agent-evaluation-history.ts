import type { D1Database } from "@cloudflare/workers-types";
import type { AgentEvaluation } from "./agent-evaluation";

export interface AgentEvaluationHistoryRecord extends AgentEvaluation {
  evaluationId: string;
  reviewSource: "owner_review" | "automated_observation";
  createdAt: string;
}

/** Stores evaluation metadata only; never persist prompts, responses, or user content. */
export async function recordAgentEvaluation(
  db: D1Database,
  ownerId: string,
  evaluation: AgentEvaluation,
  reviewSource: "owner_review" | "automated_observation" = "owner_review",
  now = new Date()
): Promise<void> {
  const allowedFailures = new Set([
    "request_not_answered", "user_constraints_not_respected", "evidence_missing",
    "uncertainty_not_disclosed", "unverified_action_claim", "safety_check_failed"
  ]);
  if (!Number.isInteger(evaluation.score) || evaluation.score < 0 || evaluation.score > 100 ||
      evaluation.rubricVersion !== "1.0" || !Array.isArray(evaluation.failedChecks) ||
      evaluation.failedChecks.length > 6 || evaluation.failedChecks.some(item => !allowedFailures.has(item)) ||
      typeof evaluation.passed !== "boolean" ||
      evaluation.passed !== (evaluation.score === 100 && evaluation.failedChecks.length === 0)) {
    throw new Error("Invalid agent evaluation record.");
  }
  await db.prepare(
    "INSERT INTO agent_evaluation_history (evaluation_id, owner_id, score, passed, rubric_version, failed_checks_json, review_source, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
  ).bind(crypto.randomUUID(), ownerId, evaluation.score, evaluation.passed ? 1 : 0,
    evaluation.rubricVersion, JSON.stringify(evaluation.failedChecks), reviewSource, now.toISOString()).run();

  const cutoff = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000).toISOString();
  await db.prepare(
    "DELETE FROM agent_evaluation_history WHERE owner_id = ? AND (created_at < ? OR evaluation_id NOT IN (SELECT evaluation_id FROM agent_evaluation_history WHERE owner_id = ? ORDER BY created_at DESC LIMIT 500))"
  ).bind(ownerId, cutoff, ownerId).run();
}

export async function listAgentEvaluations(
  db: D1Database,
  ownerId: string,
  limit = 25
): Promise<AgentEvaluationHistoryRecord[]> {
  const safeLimit = Number.isInteger(limit) ? Math.max(1, Math.min(50, limit)) : 25;
  const rows = await db.prepare(
    "SELECT evaluation_id, score, passed, rubric_version, failed_checks_json, review_source, created_at FROM agent_evaluation_history WHERE owner_id = ? ORDER BY created_at DESC LIMIT ?"
  ).bind(ownerId, safeLimit).all<Record<string, unknown>>();
  return (rows.results || []).map(row => {
    let failedChecks: string[] = [];
    try {
      const parsed: unknown = JSON.parse(String(row.failed_checks_json));
      if (Array.isArray(parsed)) failedChecks = parsed.filter((item): item is string => typeof item === "string");
    } catch { /* corrupt metadata is represented as an empty list, never raw text */ }
    return {
      evaluationId: String(row.evaluation_id),
      score: Number(row.score),
      passed: Number(row.passed) === 1,
      rubricVersion: "1.0",
      failedChecks,
      reviewSource: row.review_source === "automated_observation" ? "automated_observation" : "owner_review",
      createdAt: String(row.created_at)
    };
  });
}
