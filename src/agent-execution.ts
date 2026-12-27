import type { D1Database } from "@cloudflare/workers-types";

export type LoggedToolName = "calculator" | "unit_converter" | "current_time" | "text_stats" | "percentage" | "date_difference" | "wikipedia_search" | "public_research_search" | "file_read";
export type LoggedToolStatus = "succeeded" | "failed";

export interface AgentExecutionRecord {
  executionId: string;
  toolName: LoggedToolName;
  status: LoggedToolStatus;
  durationMs: number;
  createdAt: string;
}

export async function recordAgentExecution(
  db: D1Database,
  ownerId: string,
  toolName: LoggedToolName,
  status: LoggedToolStatus,
  durationMs: number,
  now = new Date()
): Promise<void> {
  const safeDuration = Number.isFinite(durationMs) ? Math.max(0, Math.min(120_000, Math.round(durationMs))) : 0;
  await db.prepare(
    "INSERT INTO agent_execution_log (execution_id, owner_id, tool_name, status, duration_ms, created_at) VALUES (?, ?, ?, ?, ?, ?)"
  ).bind(crypto.randomUUID(), ownerId, toolName, status, safeDuration, now.toISOString()).run();

  // Keep a bounded audit trail: at most 200 records per owner and 30 days.
  const retentionCutoff = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();
  await db.prepare(
    "DELETE FROM agent_execution_log WHERE owner_id = ? AND (created_at < ? OR execution_id NOT IN (SELECT execution_id FROM agent_execution_log WHERE owner_id = ? ORDER BY created_at DESC LIMIT 200))"
  ).bind(ownerId, retentionCutoff, ownerId).run();
}

export async function listAgentExecutions(
  db: D1Database,
  ownerId: string,
  limit = 25
): Promise<AgentExecutionRecord[]> {
  const safeLimit = Number.isInteger(limit) ? Math.max(1, Math.min(50, limit)) : 25;
  const rows = await db.prepare(
    "SELECT execution_id, tool_name, status, duration_ms, created_at FROM agent_execution_log WHERE owner_id = ? ORDER BY created_at DESC LIMIT ?"
  ).bind(ownerId, safeLimit).all<Record<string, unknown>>();
  return (rows.results || []).map(row => ({
    executionId: String(row.execution_id),
    toolName: row.tool_name as LoggedToolName,
    status: row.status as LoggedToolStatus,
    durationMs: Number(row.duration_ms) || 0,
    createdAt: String(row.created_at)
  }));
}
