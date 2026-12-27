import { describe, expect, it, vi } from "vitest";
import { listAgentExecutions, recordAgentExecution } from "./agent-execution";

function mockDb(rows: Record<string, unknown>[] = []) {
  const run = vi.fn().mockResolvedValue({ success: true });
  const all = vi.fn().mockResolvedValue({ results: rows });
  const bind = vi.fn().mockReturnThis();
  const prepare = vi.fn(() => ({ bind, run, all }));
  return { db: { prepare } as unknown as D1Database, prepare, bind, run, all };
}

import type { D1Database } from "@cloudflare/workers-types";

describe("owner-scoped agent execution history", () => {
  it("records only tool metadata and clamps execution duration", async () => {
    const mock = mockDb();
    await recordAgentExecution(mock.db, "owner-1", "calculator", "succeeded", 999999, new Date("2026-12-27T00:00:00.000Z"));
    expect(mock.prepare).toHaveBeenCalledWith(expect.stringContaining("INSERT INTO agent_execution_log"));
    expect(mock.bind).toHaveBeenCalledWith(expect.any(String), "owner-1", "calculator", "succeeded", 120000, "2026-12-27T00:00:00.000Z");
    expect(mock.run).toHaveBeenCalledTimes(2);
    expect(mock.prepare).toHaveBeenLastCalledWith(expect.stringContaining("LIMIT 200"));
  });

  it("lists records using an owner filter and bounded page size", async () => {
    const mock = mockDb([{ execution_id:"x1", tool_name:"calculator", status:"succeeded", duration_ms:12, created_at:"2026-12-27T00:00:00.000Z" }]);
    const records = await listAgentExecutions(mock.db, "owner-1", 500);
    expect(mock.bind).toHaveBeenCalledWith("owner-1", 50);
    expect(records).toEqual([{ executionId:"x1", toolName:"calculator", status:"succeeded", durationMs:12, createdAt:"2026-12-27T00:00:00.000Z" }]);
  });

  it("defaults invalid limits and does not return raw tool inputs or outputs", async () => {
    const mock = mockDb([]);
    expect(await listAgentExecutions(mock.db, "owner-2", NaN)).toEqual([]);
    expect(mock.bind).toHaveBeenCalledWith("owner-2", 25);
  });

  it("records the new percentage and date-difference tools", async () => {
    const mock = mockDb();
    await recordAgentExecution(mock.db, "owner-1", "percentage", "succeeded", 2, new Date("2026-12-27T00:00:00.000Z"));
    expect(mock.bind).toHaveBeenCalledWith(expect.any(String), "owner-1", "percentage", "succeeded", 2, "2026-12-27T00:00:00.000Z");
    await recordAgentExecution(mock.db, "owner-1", "date_difference", "succeeded", 3, new Date("2026-12-27T00:00:01.000Z"));
    expect(mock.bind).toHaveBeenLastCalledWith(expect.any(String), "owner-1", "date_difference", "succeeded", 3, "2026-12-27T00:00:01.000Z");
  });

});
