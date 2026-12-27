import { describe, expect, it } from "vitest";
import { cancelMissionAndExpireActionTickets } from "./mission-cancellation";

function createDatabase(changes: [number, number]) {
  const prepared: Array<{ sql: string; values: unknown[] }> = [];
  const database = {
    prepare(sql: string) {
      return {
        bind(...values: unknown[]) {
          const statement = { sql, values };
          prepared.push(statement);
          return statement;
        }
      };
    },
    async batch(statements: unknown[]) {
      expect(statements).toHaveLength(2);
      return changes.map(value => ({ meta: { changes: value } }));
    }
  } as unknown as D1Database;
  return { database, prepared };
}

describe("mission cancellation ticket invalidation", () => {
  it("cancels only the owner-scoped active mission and expires pending/approved tickets", async () => {
    const { database, prepared } = createDatabase([1, 2]);
    const result = await cancelMissionAndExpireActionTickets(
      database, "mission-1", "owner-1", "2026-12-28T00:00:00.000Z"
    );

    expect(result).toEqual({ cancelled: true, expiredTicketCount: 2 });
    expect(prepared).toHaveLength(2);
    expect(prepared[0].sql).toContain("mission_id = ? AND owner_id = ?");
    expect(prepared[0].sql).toContain("status IN ('draft','queued','running')");
    expect(prepared[0].values).toEqual(["2026-12-28T00:00:00.000Z", "mission-1", "owner-1"]);
    expect(prepared[1].sql).toContain("status IN ('pending','approved')");
    expect(prepared[1].sql).toContain("status = 'cancelled'");
    expect(prepared[1].sql).toContain("changes() = 1");
    expect(prepared[1].values).toEqual([
      "mission-1", "owner-1", "mission-1", "owner-1", "2026-12-28T00:00:00.000Z"
    ]);
  });

  it("reports a repeated or stale cancellation as unsuccessful and no tickets expired", async () => {
    const { database } = createDatabase([0, 0]);
    await expect(cancelMissionAndExpireActionTickets(
      database, "mission-1", "owner-1", "2026-12-28T00:00:00.000Z"
    )).resolves.toEqual({ cancelled: false, expiredTicketCount: 0 });
  });

  it("does not claim tickets expired when cancellation succeeded but none were outstanding", async () => {
    const { database } = createDatabase([1, 0]);
    await expect(cancelMissionAndExpireActionTickets(
      database, "mission-1", "owner-1", "2026-12-28T00:00:00.000Z"
    )).resolves.toEqual({ cancelled: true, expiredTicketCount: 0 });
  });
});
