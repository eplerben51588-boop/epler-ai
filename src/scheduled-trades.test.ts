import { describe, expect, it } from "vitest";
import { processDueScheduledTrades, validateScheduledTradeInput } from "./scheduled-trades";

const now = Date.parse("2026-12-25T12:00:00.000Z");
const valid = {
  connectionId: "conn-123",
  symbol: "btcusdt",
  side: "buy",
  maxQuoteAmount: 50,
  maxQuantity: 0.002,
  limitPrice: 50000,
  maxSlippageBps: 25,
  scheduledAt: "2026-12-25T12:02:00.000Z",
  expiresAt: "2026-12-25T13:02:00.000Z"
};

describe("scheduled trade instruction validation", () => {
  it("normalizes and accepts a bounded future instruction", () => {
    const result = validateScheduledTradeInput(valid, now);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.symbol).toBe("BTCUSDT");
      expect(result.value.maxQuoteAmount).toBe(50);
      expect(result.value.scheduledAt).toBe(valid.scheduledAt);
    }
  });

  it.each([
    ["missing connection", { ...valid, connectionId: "" }],
    ["invalid symbol", { ...valid, symbol: "BTC/USDT" }],
    ["invalid side", { ...valid, side: "withdraw" }],
    ["zero spend", { ...valid, maxQuoteAmount: 0 }],
    ["non-finite spend", { ...valid, maxQuoteAmount: Number.NaN }],
    ["negative quantity", { ...valid, maxQuantity: -1 }],
    ["zero limit", { ...valid, limitPrice: 0 }],
    ["slippage above cap", { ...valid, maxSlippageBps: 101 }],
    ["schedule too soon", { ...valid, scheduledAt: "2026-12-25T12:00:30.000Z" }],
    ["expiry before schedule", { ...valid, expiresAt: "2026-12-25T12:01:00.000Z" }],
    ["expiry beyond seven days", { ...valid, expiresAt: "2027-01-02T12:02:00.000Z" }]
  ])("rejects %s", (_label, input) => {
    expect(validateScheduledTradeInput(input, now).ok).toBe(false);
  });

  it("does not enable live execution through validation", () => {
    const result = validateScheduledTradeInput(valid, now);
    expect(result.ok).toBe(true);
    expect("liveExecutionEnabled" in (result as object)).toBe(false);
  });
});


describe("scheduled trade expiry maintenance", () => {
  it("avoids the expiry UPDATE when no approved or pending schedules are expired", async () => {
    const statements: string[] = [];
    const db = {
      prepare(statement: string) {
        statements.push(statement);
        return { bind() {
          return {
            all: async () => ({ results: [] }),
            first: async () => null,
            run: async () => ({ meta: { changes: 0 } })
          };
        } };
      }
    } as unknown as D1Database;
    await processDueScheduledTrades({ MEDIA_DB: db } as unknown as Env, new Date("2026-12-25T12:00:00.000Z"));
    expect(statements.some(statement => statement.startsWith("SELECT 1 AS candidate"))).toBe(true);
    expect(statements.some(statement => statement.startsWith("UPDATE scheduled_trade_instructions SET status='skipped'"))).toBe(false);
  });
});
