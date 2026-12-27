import type { D1Database } from "@cloudflare/workers-types";

export interface AgentResponseObservationInput {
  responseBytes: number;
  toolUsed: boolean;
  toolSucceeded: boolean | null;
  researchUsed: boolean;
  researchSucceeded: boolean | null;
  orchestrationUsed: boolean;
}
export interface AgentResponseObservation extends AgentResponseObservationInput {
  observationId: string;
  responseNonempty: boolean;
  createdAt: string;
}

/** Stores operational quality signals only. Never stores response text or prompt content. */
export async function recordAgentResponseObservation(
  db: D1Database,
  ownerId: string,
  input: AgentResponseObservationInput,
  now = new Date()
): Promise<void> {
  if (!Number.isInteger(input.responseBytes) || input.responseBytes < 0 || input.responseBytes > 2 * 1024 * 1024 ||
      typeof input.toolUsed !== "boolean" || typeof input.researchUsed !== "boolean" ||
      typeof input.orchestrationUsed !== "boolean" ||
      (input.toolUsed ? typeof input.toolSucceeded !== "boolean" : input.toolSucceeded !== null) ||
      (input.researchUsed ? typeof input.researchSucceeded !== "boolean" : input.researchSucceeded !== null)) {
    throw new Error("Invalid response observation.");
  }
  await db.prepare(
    "INSERT INTO agent_response_observations (observation_id, owner_id, response_nonempty, response_bytes, tool_used, tool_succeeded, research_used, research_succeeded, orchestration_used, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
  ).bind(crypto.randomUUID(), ownerId, input.responseBytes > 0 ? 1 : 0, input.responseBytes,
    input.toolUsed ? 1 : 0, input.toolSucceeded === null ? null : input.toolSucceeded ? 1 : 0,
    input.researchUsed ? 1 : 0, input.researchSucceeded === null ? null : input.researchSucceeded ? 1 : 0,
    input.orchestrationUsed ? 1 : 0, now.toISOString()).run();
  const cutoff = new Date(now.getTime() - 90 * 86400000).toISOString();
  await db.prepare(
    "DELETE FROM agent_response_observations WHERE owner_id = ? AND (created_at < ? OR observation_id NOT IN (SELECT observation_id FROM agent_response_observations WHERE owner_id = ? ORDER BY created_at DESC LIMIT 500))"
  ).bind(ownerId, cutoff, ownerId).run();
}

export async function listAgentResponseObservations(
  db: D1Database, ownerId: string, limit = 25
): Promise<AgentResponseObservation[]> {
  const safeLimit = Number.isInteger(limit) ? Math.max(1, Math.min(50, limit)) : 25;
  const rows = await db.prepare(
    "SELECT observation_id, response_nonempty, response_bytes, tool_used, tool_succeeded, research_used, research_succeeded, orchestration_used, created_at FROM agent_response_observations WHERE owner_id = ? ORDER BY created_at DESC LIMIT ?"
  ).bind(ownerId, safeLimit).all<Record<string, unknown>>();
  return (rows.results || []).map(row => ({
    observationId: String(row.observation_id),
    responseNonempty: Number(row.response_nonempty) === 1,
    responseBytes: Number(row.response_bytes),
    toolUsed: Number(row.tool_used) === 1,
    toolSucceeded: row.tool_succeeded === null ? null : Number(row.tool_succeeded) === 1,
    researchUsed: Number(row.research_used) === 1,
    researchSucceeded: row.research_succeeded === null ? null : Number(row.research_succeeded) === 1,
    orchestrationUsed: Number(row.orchestration_used) === 1,
    createdAt: String(row.created_at)
  }));
}
