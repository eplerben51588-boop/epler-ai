import { describe, expect, it, vi } from "vitest";
import type { D1Database } from "@cloudflare/workers-types";
import { listAgentEvaluations, recordAgentEvaluation } from "./agent-evaluation-history";
import type { AgentEvaluation } from "./agent-evaluation";

function mockDb(rows: Record<string, unknown>[] = []) {
  const run = vi.fn().mockResolvedValue({ success: true });
  const all = vi.fn().mockResolvedValue({ results: rows });
  const bind = vi.fn().mockReturnThis();
  const prepare = vi.fn(() => ({ bind, run, all }));
  return { db: { prepare } as unknown as D1Database, prepare, bind, run, all };
}
const valid: AgentEvaluation = { score:100, passed:true, failedChecks:[], rubricVersion:"1.0" };

describe("private agent evaluation history", () => {
  it("stores only owner-scoped rubric metadata and applies bounded retention", async () => {
    const mock = mockDb();
    await recordAgentEvaluation(mock.db, "owner-a", valid, "owner_review", new Date("2026-12-27T00:00:00Z"));
    expect(mock.prepare).toHaveBeenCalledWith(expect.stringContaining("INSERT INTO agent_evaluation_history"));
    expect(mock.bind).toHaveBeenCalledWith(expect.any(String), "owner-a", 100, 1, "1.0", "[]", "owner_review", "2026-12-27T00:00:00.000Z");
    expect(mock.run).toHaveBeenCalledTimes(2);
    expect(mock.prepare).toHaveBeenLastCalledWith(expect.stringContaining("LIMIT 500"));
  });

  it("rejects inconsistent or invalid score records", async () => {
    const mock = mockDb();
    await expect(recordAgentEvaluation(mock.db, "owner-a", { ...valid, score:80 })).rejects.toThrow("Invalid agent evaluation");
    await expect(recordAgentEvaluation(mock.db, "owner-a", { ...valid, failedChecks:["raw_prompt"] })).rejects.toThrow("Invalid agent evaluation");
  });

  it("lists only bounded metadata for the requested owner", async () => {
    const mock = mockDb([{ evaluation_id:"ev-1", score:80, passed:0, rubric_version:"1.0", failed_checks_json:'["unverified_action_claim"]', review_source:"owner_review", created_at:"2026-12-27T00:00:00Z" }]);
    const result = await listAgentEvaluations(mock.db, "owner-a", 999);
    expect(mock.bind).toHaveBeenCalledWith("owner-a", 50);
    expect(result[0]).toMatchObject({ evaluationId:"ev-1", score:80, passed:false, failedChecks:["unverified_action_claim"] });
    expect(result[0]).not.toHaveProperty("prompt");
    expect(result[0]).not.toHaveProperty("response");
  });

  it("defaults malformed page limits", async () => {
    const mock = mockDb();
    await listAgentEvaluations(mock.db, "owner-b", NaN);
    expect(mock.bind).toHaveBeenCalledWith("owner-b", 25);
  });
});
