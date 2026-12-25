export type TradeSide = "buy" | "sell";
export type StrategyIntervalMinutes = 5 | 15 | 30 | 60 | 240 | 1440;
export type PortfolioStrategySchedule = {
  label: string;
  intervalMinutes: StrategyIntervalMinutes;
  allowedSymbols: string[];
  quoteAsset: string;
  maxOrderValue: number;
  maxDailyLoss: number;
  maxPortfolioExposurePct: number;
};
export type ScheduleValidation = { ok: true; schedule: PortfolioStrategySchedule } | { ok: false; error: string };

const intervals = new Set<number>([5, 15, 30, 60, 240, 1440]);
const finiteRange = (value: unknown, min: number, max: number): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;

/** Strictly validate a monitoring plan. This grants no exchange permissions and places no orders. */
export function validatePortfolioStrategySchedule(value: unknown): ScheduleValidation {
  if (!value || typeof value !== "object" || Array.isArray(value)) return { ok: false, error: "Provide a strategy schedule object." };
  const body = value as Record<string, unknown>;
  const label = typeof body.label === "string" ? body.label.trim() : "Portfolio monitor";
  const intervalMinutes = body.intervalMinutes;
  const quoteAsset = typeof body.quoteAsset === "string" ? body.quoteAsset.trim().toUpperCase() : "USDT";
  const symbols = Array.isArray(body.allowedSymbols) ? body.allowedSymbols : [];
  if (!label || label.length > 60) return { ok: false, error: "Schedule label must contain 1–60 characters." };
  if (typeof intervalMinutes !== "number" || !intervals.has(intervalMinutes)) return { ok: false, error: "Choose a monitoring interval of 5, 15, 30, 60, 240, or 1,440 minutes." };
  if (!/^[A-Z0-9]{2,12}$/.test(quoteAsset)) return { ok: false, error: "Quote asset is invalid." };
  if (symbols.length < 1 || symbols.length > 20 || symbols.some(s => typeof s !== "string" || !/^[A-Z0-9]{2,20}$/.test(s.trim().toUpperCase()))) {
    return { ok: false, error: "Provide 1–20 valid uppercase market symbols." };
  }
  const allowedSymbols = [...new Set((symbols as string[]).map(s => s.trim().toUpperCase()))];
  if (allowedSymbols.length !== symbols.length) return { ok: false, error: "Duplicate symbols are not allowed." };
  if (!finiteRange(body.maxOrderValue, 1, 1_000_000_000)) return { ok: false, error: "Maximum order value must be between 1 and 1,000,000,000." };
  if (!finiteRange(body.maxDailyLoss, 1, 1_000_000_000)) return { ok: false, error: "Maximum daily loss must be between 1 and 1,000,000,000." };
  if (!finiteRange(body.maxPortfolioExposurePct, 1, 100)) return { ok: false, error: "Maximum portfolio exposure must be between 1% and 100%." };
  return { ok: true, schedule: { label, intervalMinutes: intervalMinutes as StrategyIntervalMinutes, allowedSymbols, quoteAsset, maxOrderValue: body.maxOrderValue, maxDailyLoss: body.maxDailyLoss, maxPortfolioExposurePct: body.maxPortfolioExposurePct } };
}

export function isScheduleDue(nextCheckAt: string, nowMs = Date.now()): boolean {
  const parsed = Date.parse(nextCheckAt);
  return Number.isFinite(parsed) && parsed <= nowMs;
}

export type TradeProposalInput = {
  scheduleId: string; connectionId: string; symbol: string; side: TradeSide;
  quantity: number; estimatedPrice: number; estimatedFee: number;
  riskChecksPassed: boolean; balanceVerified: boolean; dataFresh: boolean;
};
export function buildTradeProposal(input: TradeProposalInput) {
  const reasons: string[] = [];
  if (!/^[0-9a-f-]{36}$/i.test(input.scheduleId) || !/^[0-9a-f-]{36}$/i.test(input.connectionId)) reasons.push("A valid schedule and connected account are required.");
  if (!/^[A-Z0-9]{2,20}$/.test(input.symbol)) reasons.push("Market symbol is invalid.");
  if (input.side !== "buy" && input.side !== "sell") reasons.push("Trade side is invalid.");
  if (!finiteRange(input.quantity, Number.MIN_VALUE, 1e12) || !finiteRange(input.estimatedPrice, Number.MIN_VALUE, 1e15) || !finiteRange(input.estimatedFee, 0, 1e12)) reasons.push("Quantity, estimated price, or fee is invalid.");
  if (!input.riskChecksPassed) reasons.push("Portfolio risk checks did not pass.");
  if (!input.balanceVerified) reasons.push("The selected account balance is not verified.");
  if (!input.dataFresh) reasons.push("Market data is stale or unavailable.");
  if (reasons.length) return { ok: false as const, reasons, executionEnabled: false as const };
  const quoteAmount = Number((input.quantity * input.estimatedPrice).toFixed(8));
  return {
    ok: true as const,
    proposal: {
      scheduleId: input.scheduleId, connectionId: input.connectionId, symbol: input.symbol,
      side: input.side, quantity: input.quantity, estimatedPrice: input.estimatedPrice,
      quoteAmount, estimatedFee: input.estimatedFee,
      status: "proposed" as const, expiresInSeconds: 300,
      requiredConfirmation: "A separate explicit confirmation of this exact order is mandatory.",
      executionEnabled: false as const
    }
  };
}
