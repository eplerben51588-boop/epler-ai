import { analyzeCandles, type Candle, type MarketAnalysis } from "./market-intelligence";

export type ScanCandidate = {
  symbol: string;
  analysis: MarketAnalysis;
  researchScore: number;
  alerts: string[];
  classification: "research_candidate" | "watch" | "insufficient_signal";
  tradeDecision: "no_trade";
};

export function rankMarketCandidate(symbol: string, candles: Candle[], timeframe: string): ScanCandidate {
  const analysis = analyzeCandles({ market: "crypto", symbol, timeframe, candles });
  const alerts: string[] = [];
  let score = 0;
  if (analysis.structure.bias === "bullish") score += 25;
  else if (analysis.structure.bias === "bearish") score += 25;
  if (analysis.indicators.latestVolumeRatio !== null && analysis.indicators.latestVolumeRatio >= 1.5) { score += 15; alerts.push("Relative volume is elevated; verify catalyst and liquidity."); }
  if (analysis.indicators.rsi14 >= 70 || analysis.indicators.rsi14 <= 30) { score += 10; alerts.push("RSI is at an extreme; reversal or continuation risk requires context."); }
  const latest = candles[candles.length - 1], prior = candles[candles.length - 2];
  const movePct = Math.abs((latest.close / prior.close - 1) * 100);
  if (movePct >= 5) alerts.push("Latest candle moved at least 5%; check volatility, spread, and event risk.");
  if (analysis.latestCandle.pattern !== "none") alerts.push(`Latest bar resembles ${analysis.latestCandle.pattern}; this is not a standalone signal.`);
  if (analysis.structure.bias !== "mixed") score += 20;
  const classification = score >= 45 ? "research_candidate" : score >= 20 ? "watch" : "insufficient_signal";
  return { symbol, analysis, researchScore: Math.min(100, score), alerts, classification, tradeDecision: "no_trade" };
}

export function validateScanSymbols(value: string | null): string[] | null {
  if (!value) return null;
  const symbols = value.split(",").map(x=>x.trim().toUpperCase());
  if (symbols.length < 1 || symbols.length > 10 || symbols.some(x=>!/^[A-Z0-9]{5,20}$/.test(x)) || new Set(symbols).size !== symbols.length) return null;
  return symbols;
}
