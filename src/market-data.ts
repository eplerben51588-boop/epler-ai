import type { Candle, MarketKind } from "./market-intelligence";

const BINANCE_INTERVALS = new Set(["1m","5m","15m","30m","1h","4h","1d","1w","1M"]);
export type MarketFeedResult = { provider: string; market: MarketKind; symbol: string; timeframe: string; fetchedAt: string; candles: Candle[]; sourceUrl: string; verifiedByProvider: true };

export async function fetchPublicMarketCandles(market: MarketKind, symbol: string, timeframe: string, limit: number, request: typeof fetch = fetch): Promise<MarketFeedResult> {
  if (market !== "crypto") throw new Error("Live public feed is currently implemented for Binance spot crypto only. Stock, memecoin token discovery, forex, and commodity adapters are not configured.");
  if (!/^[A-Z0-9]{5,20}$/.test(symbol)) throw new Error("Use a Binance spot symbol such as BTCUSDT.");
  if (!BINANCE_INTERVALS.has(timeframe)) throw new Error("Unsupported Binance candle timeframe.");
  if (!Number.isInteger(limit) || limit < 20 || limit > 500) throw new Error("Candle limit must be between 20 and 500.");
  const url = new URL("https://api.binance.com/api/v3/klines");
  url.searchParams.set("symbol", symbol);
  url.searchParams.set("interval", timeframe);
  url.searchParams.set("limit", String(limit));
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await request(url.toString(), { method: "GET", headers: { accept: "application/json" }, signal: controller.signal });
    if (!response.ok) throw new Error(`Market provider returned HTTP ${response.status}.`);
    const raw: unknown = await response.json();
    if (!Array.isArray(raw) || raw.length < 20 || raw.length > 500) throw new Error("Market provider returned an invalid candle series.");
    const candles: Candle[] = [];
    let previous = -Infinity;
    for (const row of raw) {
      if (!Array.isArray(row) || row.length < 6) throw new Error("Market provider returned malformed OHLCV data.");
      const [timestamp, open, high, low, close, volume] = row;
      const candle = { timestamp: Number(timestamp), open: Number(open), high: Number(high), low: Number(low), close: Number(close), volume: Number(volume) };
      if (!Number.isSafeInteger(candle.timestamp) || candle.timestamp <= previous ||
          ![candle.open,candle.high,candle.low,candle.close].every(n => Number.isFinite(n) && n > 0) ||
          !Number.isFinite(candle.volume) || candle.volume < 0 ||
          candle.high < Math.max(candle.open,candle.close,candle.low) ||
          candle.low > Math.min(candle.open,candle.close,candle.high)) throw new Error("Market provider returned invalid or unordered candle values.");
      previous = candle.timestamp;
      candles.push(candle);
    }
    return { provider: "Binance public spot market data", market, symbol, timeframe, fetchedAt: new Date().toISOString(), candles, sourceUrl: url.toString(), verifiedByProvider: true };
  } finally {
    clearTimeout(timeout);
  }
}
