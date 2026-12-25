export type MarketKind = "stock" | "crypto" | "memecoin" | "forex" | "commodity";
export type Candle = { timestamp: number; open: number; high: number; low: number; close: number; volume: number };
export type MarketAnalysisInput = { market: MarketKind; symbol: string; timeframe: string; candles: Candle[] };

export type MarketAnalysis = {
  market: MarketKind;
  symbol: string;
  timeframe: string;
  barsAnalyzed: number;
  latestBarAt: string;
  indicators: { ema20: number; ema50: number | null; rsi14: number; atr14: number; averageVolume20: number; latestVolumeRatio: number | null };
  structure: { bias: "bullish" | "bearish" | "mixed"; latestClose: number; recentHigh: number; recentLow: number };
  latestCandle: { bodyPercent: number; upperWickPercent: number; lowerWickPercent: number; pattern: "doji" | "hammer_like" | "shooting_star_like" | "none" };
  observations: string[];
  limitations: string[];
  decision: "no_trade";
  executionEnabled: false;
};

const MARKET_KINDS = new Set<MarketKind>(["stock", "crypto", "memecoin", "forex", "commodity"]);
const TIMEFRAMES = new Set(["1m", "5m", "15m", "30m", "1h", "4h", "1d", "1w", "1M"]);
const finitePositive = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;

export function validateMarketAnalysisInput(value: unknown): { ok: true; input: MarketAnalysisInput } | { ok: false; error: string } {
  if (!value || typeof value !== "object" || Array.isArray(value)) return { ok: false, error: "Provide a market analysis object." };
  const body = value as Record<string, unknown>;
  if (typeof body.market !== "string" || !MARKET_KINDS.has(body.market as MarketKind)) return { ok: false, error: "Unsupported market category." };
  if (typeof body.symbol !== "string" || !/^[A-Za-z0-9._:/-]{1,40}$/.test(body.symbol.trim())) return { ok: false, error: "Provide a valid symbol (1–40 letters, numbers, or . _ : / -)." };
  if (typeof body.timeframe !== "string" || !TIMEFRAMES.has(body.timeframe)) return { ok: false, error: "Unsupported timeframe." };
  if (!Array.isArray(body.candles) || body.candles.length < 20 || body.candles.length > 500) return { ok: false, error: "Provide between 20 and 500 chronological OHLCV candles." };
  const candles: Candle[] = [];
  let previousTimestamp = -Infinity;
  for (const raw of body.candles) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, error: "Each candle must be an OHLCV object." };
    const c = raw as Record<string, unknown>;
    const { timestamp, open, high, low, close, volume } = c;
    if (typeof timestamp !== "number" || !Number.isSafeInteger(timestamp) || timestamp <= previousTimestamp ||
        !finitePositive(open) || !finitePositive(high) || !finitePositive(low) || !finitePositive(close) ||
        typeof volume !== "number" || !Number.isFinite(volume) || volume < 0 ||
        high < Math.max(open, close, low) || low > Math.min(open, close, high)) {
      return { ok: false, error: "Candles must have ascending millisecond timestamps, valid positive OHLC prices, and non-negative volume." };
    }
    previousTimestamp = timestamp;
    candles.push({ timestamp, open, high, low, close, volume });
  }
  return { ok: true, input: { market: body.market as MarketKind, symbol: body.symbol.trim().toUpperCase(), timeframe: body.timeframe, candles } };
}

function ema(values: number[], period: number): number {
  const k = 2 / (period + 1);
  let value = values.slice(0, period).reduce((sum, n) => sum + n, 0) / period;
  for (const next of values.slice(period)) value = next * k + value * (1 - k);
  return value;
}

function rsi(values: number[], period = 14): number {
  let gains = 0, losses = 0;
  for (let i = 1; i <= period; i++) {
    const change = values[i] - values[i - 1];
    if (change > 0) gains += change; else losses -= change;
  }
  let averageGain = gains / period, averageLoss = losses / period;
  for (let i = period + 1; i < values.length; i++) {
    const change = values[i] - values[i - 1];
    averageGain = (averageGain * (period - 1) + Math.max(0, change)) / period;
    averageLoss = (averageLoss * (period - 1) + Math.max(0, -change)) / period;
  }
  if (averageLoss === 0) return averageGain === 0 ? 50 : 100;
  return 100 - 100 / (1 + averageGain / averageLoss);
}

function atr(candles: Candle[], period = 14): number {
  const ranges = candles.slice(1).map((c, i) => Math.max(c.high - c.low, Math.abs(c.high - candles[i].close), Math.abs(c.low - candles[i].close)));
  return ranges.slice(-period).reduce((sum, n) => sum + n, 0) / Math.min(period, ranges.length);
}

function round(value: number, digits = 6): number {
  return Number(value.toFixed(digits));
}

export function analyzeCandles(input: MarketAnalysisInput): MarketAnalysis {
  const candles = input.candles;
  const closes = candles.map(c => c.close);
  const latest = candles[candles.length - 1];
  const ema20 = ema(closes, 20);
  const ema50 = closes.length >= 50 ? ema(closes, 50) : null;
  const rsiValue = rsi(closes);
  const averageVolume20 = candles.slice(-20).reduce((sum, c) => sum + c.volume, 0) / 20;
  const latestVolumeRatio = averageVolume20 > 0 ? latest.volume / averageVolume20 : null;
  const recent = candles.slice(-20);
  const recentHigh = Math.max(...recent.map(c => c.high));
  const recentLow = Math.min(...recent.map(c => c.low));
  const range = latest.high - latest.low;
  const body = Math.abs(latest.close - latest.open);
  const upperWick = latest.high - Math.max(latest.open, latest.close);
  const lowerWick = Math.min(latest.open, latest.close) - latest.low;
  const bodyPercent = range > 0 ? body / range * 100 : 0;
  const upperWickPercent = range > 0 ? upperWick / range * 100 : 0;
  const lowerWickPercent = range > 0 ? lowerWick / range * 100 : 0;
  let pattern: MarketAnalysis["latestCandle"]["pattern"] = "none";
  if (bodyPercent <= 10) pattern = "doji";
  else if (lowerWickPercent >= 60 && bodyPercent <= 30) pattern = "hammer_like";
  else if (upperWickPercent >= 60 && bodyPercent <= 30) pattern = "shooting_star_like";

  let bias: MarketAnalysis["structure"]["bias"] = "mixed";
  if (ema50 !== null && latest.close > ema20 && ema20 > ema50) bias = "bullish";
  if (ema50 !== null && latest.close < ema20 && ema20 < ema50) bias = "bearish";
  const observations: string[] = [];
  observations.push(ema50 === null ? "EMA50 trend confirmation is unavailable until at least 50 bars are supplied." : `Price/EMA structure currently has a ${bias} bias; this is descriptive, not a forecast.`);
  observations.push(rsiValue >= 70 ? "RSI14 is in a commonly watched overbought zone; this is not a sell signal by itself." : rsiValue <= 30 ? "RSI14 is in a commonly watched oversold zone; this is not a buy signal by itself." : "RSI14 is between the commonly watched 30 and 70 levels.");
  if (latestVolumeRatio !== null && latestVolumeRatio >= 2) observations.push("Latest volume is at least twice its 20-bar average; verify the source and check for event-driven activity.");
  if (pattern !== "none") observations.push(`Latest candle resembles a ${pattern.replaceAll("_", " ")}; candle shapes require contextual confirmation.`);
  const limitations = [
    "Input candles are caller-supplied and their source, completeness, adjustment policy, and freshness have not been independently verified.",
    "This first implementation calculates descriptive indicators only; it does not predict a win probability or establish positive expected value.",
    "No fees, spread, slippage, order-book depth, funding, corporate actions, macro events, or portfolio exposure are included.",
    "This endpoint cannot place, modify, or cancel orders. Real trading remains separately disabled and requires explicit per-order confirmation."
  ];
  return {
    market: input.market, symbol: input.symbol, timeframe: input.timeframe, barsAnalyzed: candles.length,
    latestBarAt: new Date(latest.timestamp).toISOString(),
    indicators: { ema20: round(ema20), ema50: ema50 === null ? null : round(ema50), rsi14: round(rsiValue, 2), atr14: round(atr(candles)), averageVolume20: round(averageVolume20), latestVolumeRatio: latestVolumeRatio === null ? null : round(latestVolumeRatio, 3) },
    structure: { bias, latestClose: latest.close, recentHigh, recentLow },
    latestCandle: { bodyPercent: round(bodyPercent, 2), upperWickPercent: round(upperWickPercent, 2), lowerWickPercent: round(lowerWickPercent, 2), pattern },
    observations, limitations, decision: "no_trade", executionEnabled: false
  };
}
