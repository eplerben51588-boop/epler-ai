import { describe, expect, it } from "vitest";
import { analyzeCandles, validateMarketAnalysisInput, type Candle } from "./market-intelligence";

function bars(count = 60): Candle[] {
  return Array.from({ length: count }, (_, i) => {
    const close = 100 + i * 0.5;
    return { timestamp: 1_800_000_000_000 + i * 60_000, open: close - 0.2, high: close + 0.5, low: close - 0.5, close, volume: 100 + i };
  });
}

describe("market intelligence candle analysis", () => {
  it("validates chronological OHLCV input and normalizes the symbol", () => {
    const result = validateMarketAnalysisInput({ market: "crypto", symbol: "btc-usdt", timeframe: "1h", candles: bars() });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.input.symbol).toBe("BTC-USDT");
  });

  it("rejects malformed OHLC, non-chronological data, and oversized series", () => {
    const invalid = bars();
    invalid[5] = { ...invalid[5], high: 1 };
    expect(validateMarketAnalysisInput({ market: "crypto", symbol: "BTC", timeframe: "1h", candles: invalid }).ok).toBe(false);
    expect(validateMarketAnalysisInput({ market: "crypto", symbol: "BTC", timeframe: "1h", candles: bars().reverse() }).ok).toBe(false);
    expect(validateMarketAnalysisInput({ market: "crypto", symbol: "BTC", timeframe: "1h", candles: bars(501) }).ok).toBe(false);
  });

  it("calculates indicators and keeps the result analysis-only", () => {
    const valid = validateMarketAnalysisInput({ market: "stock", symbol: "ABC", timeframe: "1d", candles: bars() });
    expect(valid.ok).toBe(true);
    if (!valid.ok) return;
    const result = analyzeCandles(valid.input);
    expect(result.indicators.ema20).toBeGreaterThan(0);
    expect(result.indicators.ema50).not.toBeNull();
    expect(result.indicators.rsi14).toBe(100);
    expect(result.decision).toBe("no_trade");
    expect(result.executionEnabled).toBe(false);
    expect(result.limitations.length).toBeGreaterThan(0);
  });

  it("does not fabricate EMA50 when fewer than 50 bars are supplied", () => {
    const valid = validateMarketAnalysisInput({ market: "forex", symbol: "EURUSD", timeframe: "15m", candles: bars(20) });
    expect(valid.ok).toBe(true);
    if (valid.ok) expect(analyzeCandles(valid.input).indicators.ema50).toBeNull();
  });
});
