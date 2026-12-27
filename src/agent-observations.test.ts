import { describe, expect, it, vi } from "vitest";
import type { D1Database } from "@cloudflare/workers-types";
import { listAgentResponseObservations, recordAgentResponseObservation } from "./agent-observations";

function mockDb(rows: Record<string, unknown>[] = []) {
  const run = vi.fn().mockResolvedValue({ success: true });
  const all = vi.fn().mockResolvedValue({ results: rows });
  const bind = vi.fn().mockReturnThis();
  const prepare = vi.fn(() => ({ bind, run, all }));
  return { db: { prepare } as unknown as D1Database, prepare, bind, run, all };
}
const input = { responseBytes:123, toolUsed:true, toolSucceeded:true, researchUsed:false, researchSucceeded:null, orchestrationUsed:false };

describe("automatic response observations", () => {
  it("persists only operational metadata and enforces retention", async () => {
    const mock = mockDb();
    await recordAgentResponseObservation(mock.db, "owner-a", input, new Date("2026-12-27T00:00:00Z"));
    expect(mock.prepare).toHaveBeenCalledWith(expect.stringContaining("INSERT INTO agent_response_observations"));
    expect(mock.bind).toHaveBeenCalledWith(expect.any(String), "owner-a", 1, 123, 1, 1, 0, null, 0, "2026-12-27T00:00:00.000Z");
    expect(mock.run).toHaveBeenCalledTimes(2);
    expect(mock.prepare).toHaveBeenLastCalledWith(expect.stringContaining("LIMIT 500"));
  });
  it("rejects inconsistent tool and research status fields", async () => {
    const mock = mockDb();
    await expect(recordAgentResponseObservation(mock.db, "owner-a", { ...input, toolUsed:false })).rejects.toThrow("Invalid response observation");
    await expect(recordAgentResponseObservation(mock.db, "owner-a", { ...input, responseBytes:3_000_000 })).rejects.toThrow("Invalid response observation");
  });
  it("returns only bounded owner-scoped observation metadata", async () => {
    const mock = mockDb([{ observation_id:"obs-1", response_nonempty:1, response_bytes:123, tool_used:0, tool_succeeded:null, research_used:1, research_succeeded:0, orchestration_used:1, created_at:"2026-12-27T00:00:00Z" }]);
    const rows = await listAgentResponseObservations(mock.db, "owner-b", 100);
    expect(mock.bind).toHaveBeenCalledWith("owner-b", 50);
    expect(rows[0]).toMatchObject({ observationId:"obs-1", responseNonempty:true, researchUsed:true, researchSucceeded:false, orchestrationUsed:true });
    expect(rows[0]).not.toHaveProperty("response");
  });
});
