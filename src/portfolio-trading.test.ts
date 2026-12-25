import { describe, expect, it } from "vitest";
import { buildTradeProposal, isScheduleDue, validatePortfolioStrategySchedule } from "./portfolio-trading";

describe("portfolio strategy schedule validation", () => {
  const valid = { label: "BTC monitor", intervalMinutes: 15, allowedSymbols: ["BTCUSDT","ETHUSDT"], quoteAsset: "USDT", maxOrderValue: 50, maxDailyLoss: 10, maxPortfolioExposurePct: 25 };
  it("accepts a bounded monitoring schedule", () => expect(validatePortfolioStrategySchedule(valid).ok).toBe(true));
  it("rejects unsupported intervals, duplicates, and unsafe limits", () => {
    expect(validatePortfolioStrategySchedule({ ...valid, intervalMinutes: 1 }).ok).toBe(false);
    expect(validatePortfolioStrategySchedule({ ...valid, allowedSymbols: ["BTCUSDT","BTCUSDT"] }).ok).toBe(false);
    expect(validatePortfolioStrategySchedule({ ...valid, maxPortfolioExposurePct: 101 }).ok).toBe(false);
  });
});
describe("scheduled trade proposals", () => {
  const ids = { scheduleId: "11111111-1111-4111-8111-111111111111", connectionId: "22222222-2222-4222-8222-222222222222" };
  const candidate = { ...ids, symbol: "BTCUSDT", side: "buy" as const, quantity: 0.001, estimatedPrice: 90000, estimatedFee: 0.09, riskChecksPassed: true, balanceVerified: true, dataFresh: true };
  it("creates a proposal but never enables execution", () => {
    const result = buildTradeProposal(candidate);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.proposal.status).toBe("proposed");
      expect(result.proposal.requiredConfirmation).toContain("exact order");
      expect(result.proposal.executionEnabled).toBe(false);
    }
  });
  it("fails closed on missing balance, stale data, or failed risk checks", () => {
    const result = buildTradeProposal({ ...candidate, balanceVerified: false, dataFresh: false, riskChecksPassed: false });
    expect(result.ok).toBe(false);
  });
  it("only treats valid past timestamps as due", () => {
    expect(isScheduleDue("2026-01-01T00:00:00.000Z", Date.parse("2026-01-02T00:00:00Z"))).toBe(true);
    expect(isScheduleDue("not-a-date", Date.now())).toBe(false);
  });
});
