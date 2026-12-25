import type { Candle } from "./market-intelligence";

export type BacktestConfig = {
  fastPeriod: number;
  slowPeriod: number;
  initialCapital: number;
  feeBps: number;
  slippageBps: number;
  riskFraction: number;
  monteCarloRuns?: number;
  seed?: number;
};

export type BacktestResult = {
  trades: number;
  wins: number;
  losses: number;
  winRate: number;
  initialCapital: number;
  finalEquity: number;
  netReturnPct: number;
  maxDrawdownPct: number;
  profitFactor: number | null;
  totalFees: number;
  totalSlippage: number;
  equityCurve: Array<{ timestamp: number; equity: number }>;
  tradeLog: Array<{ entryAt: number; exitAt: number; entryPrice: number; exitPrice: number; quantity: number; pnl: number; fees: number; returnPct: number }>;
  monteCarlo?: { runs: number; medianReturnPct: number; fifthPercentileReturnPct: number; ninetyFifthPercentileReturnPct: number; probabilityOfLoss: number };
  limitations: string[];
};

export function validateBacktestInput(value: unknown): { ok: true; candles: Candle[]; config: BacktestConfig } | { ok: false; error: string } {
  if (!value || typeof value !== "object" || Array.isArray(value)) return { ok: false, error: "Provide a backtest request." };
  const body = value as Record<string, unknown>;
  if (!Array.isArray(body.candles) || body.candles.length < 60 || body.candles.length > 5000) return { ok: false, error: "Provide 60 to 5,000 chronological candles." };
  const candles: Candle[] = [];
  let previous = -Infinity;
  for (const raw of body.candles) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, error: "Invalid candle." };
    const c = raw as Record<string, unknown>;
    if (!Number.isSafeInteger(c.timestamp) || Number(c.timestamp) <= previous ||
      ![c.open,c.high,c.low,c.close].every(n => typeof n === "number" && Number.isFinite(n) && n > 0) ||
      typeof c.volume !== "number" || !Number.isFinite(c.volume) || c.volume < 0 ||
      Number(c.high) < Math.max(Number(c.open),Number(c.close),Number(c.low)) ||
      Number(c.low) > Math.min(Number(c.open),Number(c.close),Number(c.high))) return { ok: false, error: "Candles must be valid chronological OHLCV bars." };
    previous = Number(c.timestamp);
    candles.push({ timestamp: Number(c.timestamp), open: Number(c.open), high: Number(c.high), low: Number(c.low), close: Number(c.close), volume: Number(c.volume) });
  }
  const cfg = (body.config && typeof body.config === "object" ? body.config : {}) as Record<string, unknown>;
  const fastPeriod = cfg.fastPeriod ?? 10, slowPeriod = cfg.slowPeriod ?? 30;
  const initialCapital = cfg.initialCapital ?? 10000, feeBps = cfg.feeBps ?? 10, slippageBps = cfg.slippageBps ?? 5, riskFraction = cfg.riskFraction ?? 0.1;
  if (!Number.isInteger(fastPeriod) || !Number.isInteger(slowPeriod) || Number(fastPeriod) < 2 || Number(slowPeriod) <= Number(fastPeriod) || Number(slowPeriod) > 500 ||
      ![initialCapital,feeBps,slippageBps,riskFraction].every(n => typeof n === "number" && Number.isFinite(n)) ||
      Number(initialCapital) <= 0 || Number(initialCapital) > 1e12 || Number(feeBps) < 0 || Number(feeBps) > 500 ||
      Number(slippageBps) < 0 || Number(slippageBps) > 500 || Number(riskFraction) <= 0 || Number(riskFraction) > 1) return { ok: false, error: "Invalid strategy parameters. Require slowPeriod > fastPeriod, positive capital, costs 0–500 bps, and risk fraction up to 1." };
  const monteCarloRuns = cfg.monteCarloRuns ?? 500;
  if (!Number.isInteger(monteCarloRuns) || Number(monteCarloRuns) < 0 || Number(monteCarloRuns) > 5000) return { ok: false, error: "Monte Carlo runs must be 0–5,000." };
  return { ok: true, candles, config: { fastPeriod: Number(fastPeriod), slowPeriod: Number(slowPeriod), initialCapital: Number(initialCapital), feeBps: Number(feeBps), slippageBps: Number(slippageBps), riskFraction: Number(riskFraction), monteCarloRuns: Number(monteCarloRuns), seed: Number.isInteger(cfg.seed) ? Number(cfg.seed) : 17 } };
}

function sma(values: number[], end: number, period: number): number {
  let total = 0;
  for (let i = end - period + 1; i <= end; i++) total += values[i];
  return total / period;
}
function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => { state = (1664525 * state + 1013904223) >>> 0; return state / 4294967296; };
}
function percentile(sorted: number[], p: number): number { return sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor((sorted.length - 1) * p)))]; }

export function runBacktest(candles: Candle[], config: BacktestConfig): BacktestResult {
  const closes = candles.map(c => c.close), feeRate = config.feeBps / 10000, slipRate = config.slippageBps / 10000;
  let cash = config.initialCapital, quantity = 0, entryAt = 0, entryPrice = 0, entryFee = 0, totalFees = 0, totalSlippage = 0;
  let peak = config.initialCapital, maxDrawdownPct = 0, wins = 0, losses = 0, grossWins = 0, grossLosses = 0;
  const equityCurve: BacktestResult["equityCurve"] = [], tradeLog: BacktestResult["tradeLog"] = [], tradeReturns: number[] = [];
  for (let i = config.slowPeriod; i < candles.length; i++) {
    const fast = sma(closes, i, config.fastPeriod), slow = sma(closes, i, config.slowPeriod);
    const prevFast = sma(closes, i - 1, config.fastPeriod), prevSlow = sma(closes, i - 1, config.slowPeriod);
    const crossUp = prevFast <= prevSlow && fast > slow, crossDown = prevFast >= prevSlow && fast < slow;
    const price = candles[i].close;
    if (quantity === 0 && crossUp) {
      const notional = cash * config.riskFraction, fill = price * (1 + slipRate), fee = notional * feeRate;
      quantity = Math.max(0, (notional - fee) / fill);
      const spent = quantity * fill + fee;
      cash -= spent; entryAt = candles[i].timestamp; entryPrice = fill; entryFee = fee;
      totalFees += fee; totalSlippage += quantity * (fill - price);
    } else if (quantity > 0 && crossDown) {
      const fill = price * (1 - slipRate), proceeds = quantity * fill, fee = proceeds * feeRate;
      cash += proceeds - fee;
      const pnl = proceeds - fee - (quantity * entryPrice + entryFee);
      const invested = quantity * entryPrice + entryFee;
      const returnPct = invested > 0 ? pnl / invested * 100 : 0;
      tradeLog.push({ entryAt, exitAt: candles[i].timestamp, entryPrice, exitPrice: fill, quantity, pnl, fees: entryFee + fee, returnPct });
      tradeReturns.push(returnPct / 100);
      if (pnl >= 0) { wins++; grossWins += pnl; } else { losses++; grossLosses += Math.abs(pnl); }
      totalFees += fee; totalSlippage += quantity * (price - fill);
      quantity = 0; entryFee = 0;
    }
    const equity = cash + quantity * price;
    peak = Math.max(peak, equity);
    if (peak > 0) maxDrawdownPct = Math.max(maxDrawdownPct, (peak - equity) / peak * 100);
    equityCurve.push({ timestamp: candles[i].timestamp, equity });
  }
  const finalEquity = cash + quantity * candles[candles.length - 1].close;
  const netReturnPct = (finalEquity / config.initialCapital - 1) * 100;
  let monteCarlo: BacktestResult["monteCarlo"];
  if ((config.monteCarloRuns ?? 0) > 0 && tradeReturns.length > 0) {
    const random = seeded(config.seed ?? 17), outcomes: number[] = [];
    for (let run = 0; run < (config.monteCarloRuns ?? 0); run++) {
      let equity = config.initialCapital;
      for (let i = 0; i < tradeReturns.length; i++) equity *= Math.max(0, 1 + tradeReturns[Math.floor(random() * tradeReturns.length)]);
      outcomes.push((equity / config.initialCapital - 1) * 100);
    }
    outcomes.sort((a,b) => a-b);
    monteCarlo = { runs: outcomes.length, medianReturnPct: percentile(outcomes,.5), fifthPercentileReturnPct: percentile(outcomes,.05), ninetyFifthPercentileReturnPct: percentile(outcomes,.95), probabilityOfLoss: outcomes.filter(x=>x<0).length/outcomes.length };
  } else if ((config.monteCarloRuns ?? 0) > 0) {
    monteCarlo = { runs: 0, medianReturnPct: 0, fifthPercentileReturnPct: 0, ninetyFifthPercentileReturnPct: 0, probabilityOfLoss: 1 };
  }
  return {
    trades: tradeLog.length, wins, losses, winRate: tradeLog.length ? wins / tradeLog.length : 0,
    initialCapital: config.initialCapital, finalEquity, netReturnPct, maxDrawdownPct,
    profitFactor: grossLosses > 0 ? grossWins / grossLosses : grossWins > 0 ? null : 0,
    totalFees, totalSlippage, equityCurve: equityCurve.slice(-500), tradeLog: tradeLog.slice(-500), monteCarlo,
    limitations: [
      "This is a simplified moving-average crossover simulation, not a recommended strategy.",
      "Signals are calculated on completed candle closes and filled at that close with configured slippage; real execution may differ.",
      "No spread, market impact, funding, borrow costs, taxes, corporate actions, dividends, liquidity constraints, or partial fills are modeled.",
      "Open positions are marked to market at the final close and are not force-liquidated.",
      "Monte Carlo resamples observed trade returns and is not a forecast or guarantee; it cannot model unseen regimes."
    ]
  };
}
