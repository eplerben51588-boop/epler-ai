export type TradeRiskInput = {
  asset: string;
  confidence: number;
  confidenceThreshold?: number;
  expectedRewardPct: number;
  expectedLossPct: number;
  estimatedFeesPct: number;
  estimatedSlippagePct: number;
  availableBalance: number;
  riskBudgetPct: number;
  stopDistancePct: number;
  dailyLossPct: number;
  dailyLossLimitPct: number;
  currentPortfolioExposurePct: number;
  proposedExposurePct: number;
  maxPortfolioExposurePct: number;
  dataAgeSeconds: number;
  maxDataAgeSeconds: number;
  independentSources: number;
  accountBalanceVerified: boolean;
  strategyValidated: boolean;
  liquiditySufficient: boolean;
  abnormalMarket: boolean;
};

export type TradeRiskDecision = {
  asset: string;
  status: "rejected" | "eligible_for_owner_confirmation";
  tradeAllowed: boolean;
  executionEnabled: false;
  confidenceThreshold: number;
  estimatedNetRewardPct: number;
  estimatedRiskReward: number | null;
  maximumPositionNotional: number | null;
  rejectionReasons: string[];
  warnings: string[];
};

const finite = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
const within = (n: number, min: number, max: number) => finite(n) && n >= min && n <= max;

/**
 * Fail-closed pre-trade screening. "Eligible" means only that the supplied
 * evidence passed this screening; it never submits or authorizes an order.
 */
export function evaluateTradeRisk(input: TradeRiskInput): TradeRiskDecision {
  const threshold = input.confidenceThreshold ?? 0.95;
  const rejectionReasons: string[] = [];
  const warnings = [
    "Confidence is an estimate, not certainty; this gate cannot guarantee a winning trade.",
    "This is a pre-trade screen only. A separate owner request and exact-order confirmation are still required."
  ];
  const numericFields: Array<[string, number, number, number]> = [
    ["confidence", input.confidence, 0, 1],
    ["confidenceThreshold", threshold, 0.5, 0.999],
    ["expectedRewardPct", input.expectedRewardPct, 0, 100000],
    ["expectedLossPct", input.expectedLossPct, 0, 100000],
    ["estimatedFeesPct", input.estimatedFeesPct, 0, 100],
    ["estimatedSlippagePct", input.estimatedSlippagePct, 0, 100],
    ["availableBalance", input.availableBalance, 0, 1e15],
    ["riskBudgetPct", input.riskBudgetPct, 0.001, 10],
    ["stopDistancePct", input.stopDistancePct, 0.001, 100],
    ["dailyLossPct", input.dailyLossPct, 0, 100],
    ["dailyLossLimitPct", input.dailyLossLimitPct, 0.001, 100],
    ["currentPortfolioExposurePct", input.currentPortfolioExposurePct, 0, 100],
    ["proposedExposurePct", input.proposedExposurePct, 0.001, 100],
    ["maxPortfolioExposurePct", input.maxPortfolioExposurePct, 0.001, 100],
    ["dataAgeSeconds", input.dataAgeSeconds, 0, 31_536_000],
    ["maxDataAgeSeconds", input.maxDataAgeSeconds, 1, 86_400]
  ];
  for (const [name, value, min, max] of numericFields) {
    if (!within(value, min, max)) rejectionReasons.push(`Invalid or out-of-range ${name}.`);
  }
  if (typeof input.asset !== "string" || !/^[A-Za-z0-9._:/-]{1,40}$/.test(input.asset.trim())) rejectionReasons.push("Asset identifier is invalid.");
  if (!Number.isInteger(input.independentSources) || input.independentSources < 0 || input.independentSources > 100) rejectionReasons.push("Independent source count is invalid.");
  if (typeof input.accountBalanceVerified !== "boolean" || typeof input.strategyValidated !== "boolean" ||
      typeof input.liquiditySufficient !== "boolean" || typeof input.abnormalMarket !== "boolean") {
    rejectionReasons.push("Required risk-check flags are missing or invalid.");
  }
  const costs = input.estimatedFeesPct + input.estimatedSlippagePct;
  const netReward = input.expectedRewardPct - costs;
  const netLoss = input.expectedLossPct + costs;
  const riskReward = netLoss > 0 ? netReward / netLoss : null;
  const maximumPositionNotional = input.stopDistancePct > 0 && input.availableBalance > 0
    ? input.availableBalance * (input.riskBudgetPct / 100) / (input.stopDistancePct / 100)
    : null;

  if (input.confidence < threshold) rejectionReasons.push("Forecast confidence is below the configured high-confidence threshold.");
  if (input.expectedRewardPct <= costs) rejectionReasons.push("Expected reward does not exceed estimated fees and slippage.");
  if (riskReward === null || riskReward < 2) rejectionReasons.push("Estimated net risk/reward is below the minimum 2:1 screening threshold.");
  if (input.dataAgeSeconds > input.maxDataAgeSeconds) rejectionReasons.push("Market data is stale.");
  if (input.independentSources < 2) rejectionReasons.push("Fewer than two independent evidence sources are available.");
  if (!input.accountBalanceVerified) rejectionReasons.push("Available balance has not been verified from the selected account.");
  if (!input.strategyValidated) rejectionReasons.push("The strategy has not passed validation and out-of-sample testing.");
  if (!input.liquiditySufficient) rejectionReasons.push("Liquidity is insufficient or has not been verified.");
  if (input.abnormalMarket) rejectionReasons.push("Market conditions are flagged as abnormal.");
  if (input.dailyLossPct >= input.dailyLossLimitPct) rejectionReasons.push("The configured daily loss limit has been reached.");
  if (input.currentPortfolioExposurePct + input.proposedExposurePct > input.maxPortfolioExposurePct) rejectionReasons.push("The proposed exposure would exceed the portfolio exposure limit.");
  if (maximumPositionNotional !== null && maximumPositionNotional > input.availableBalance) warnings.push("Risk-budget sizing exceeds available balance; cap the order at verified available funds and re-evaluate all exposure limits.");

  const tradeAllowed = rejectionReasons.length === 0;
  return {
    asset: typeof input.asset === "string" ? input.asset.trim().toUpperCase() : "",
    status: tradeAllowed ? "eligible_for_owner_confirmation" : "rejected",
    tradeAllowed,
    executionEnabled: false,
    confidenceThreshold: threshold,
    estimatedNetRewardPct: Number(netReward.toFixed(6)),
    estimatedRiskReward: riskReward === null ? null : Number(riskReward.toFixed(4)),
    maximumPositionNotional: maximumPositionNotional === null ? null : Number(Math.min(maximumPositionNotional, input.availableBalance).toFixed(8)),
    rejectionReasons,
    warnings
  };
}
