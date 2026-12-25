import { describe, expect, it } from "vitest";
import { evaluateTradeRisk, type TradeRiskInput } from "./trading-risk";

const candidate: TradeRiskInput = {
  asset: "BTC-USDT", confidence: 0.98, confidenceThreshold: 0.95,
  expectedRewardPct: 6, expectedLossPct: 2, estimatedFeesPct: 0.1, estimatedSlippagePct: 0.1,
  availableBalance: 1000, riskBudgetPct: 1, stopDistancePct: 2,
  dailyLossPct: 0, dailyLossLimitPct: 3,
  currentPortfolioExposurePct: 10, proposedExposurePct: 5, maxPortfolioExposurePct: 30,
  dataAgeSeconds: 5, maxDataAgeSeconds: 30, independentSources: 3,
  accountBalanceVerified: true, strategyValidated: true, liquiditySufficient: true, abnormalMarket: false
};

describe("fail-closed trade risk screening", () => {
  it("marks a fully screened candidate as eligible only for owner confirmation", () => {
    const result = evaluateTradeRisk(candidate);
    expect(result.tradeAllowed).toBe(true);
    expect(result.status).toBe("eligible_for_owner_confirmation");
    expect(result.executionEnabled).toBe(false);
    expect(result.maximumPositionNotional).toBe(500);
  });

  it("rejects confidence below the configured threshold", () => {
    const result = evaluateTradeRisk({ ...candidate, confidence: 0.94 });
    expect(result.tradeAllowed).toBe(false);
    expect(result.rejectionReasons).toContain("Forecast confidence is below the configured high-confidence threshold.");
  });

  it("rejects stale data, unverified balances, and abnormal markets", () => {
    const result = evaluateTradeRisk({ ...candidate, dataAgeSeconds: 60, accountBalanceVerified: false, abnormalMarket: true });
    expect(result.rejectionReasons).toHaveLength(3);
  });

  it("rejects poor net reward, insufficient sources, and exposure breaches", () => {
    const result = evaluateTradeRisk({ ...candidate, expectedRewardPct: 0.1, independentSources: 1, proposedExposurePct: 25 });
    expect(result.tradeAllowed).toBe(false);
    expect(result.rejectionReasons.length).toBeGreaterThanOrEqual(3);
  });

  it("fails closed on malformed numeric inputs", () => {
    const result = evaluateTradeRisk({ ...candidate, availableBalance: Number.NaN, stopDistancePct: 0 });
    expect(result.tradeAllowed).toBe(false);
    expect(result.maximumPositionNotional).toBeNull();
  });
});
