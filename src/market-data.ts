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

const TWELVEDATA_INTERVALS: Record<string, string> = {
  "1m":"1min", "5m":"5min", "15m":"15min", "30m":"30min", "1h":"1h", "4h":"4h", "1d":"1day", "1w":"1week", "1M":"1month"
};

export async function fetchTwelveDataCandles(
  market: "stock" | "forex" | "commodity",
  symbol: string,
  timeframe: string,
  limit: number,
  apiKey: string,
  request: typeof fetch = fetch
): Promise<MarketFeedResult> {
  if (!apiKey || apiKey.length > 256) throw new Error("Twelve Data API key is not configured.");
  if (!["stock","forex","commodity"].includes(market)) throw new Error("Twelve Data adapter supports stocks, forex, and supported commodity symbols only.");
  if (!/^[A-Za-z0-9._:/ -]{1,40}$/.test(symbol) || !symbol.trim()) throw new Error("Provide a valid provider symbol.");
  if (!TWELVEDATA_INTERVALS[timeframe]) throw new Error("Unsupported Twelve Data interval.");
  if (!Number.isInteger(limit) || limit < 20 || limit > 500) throw new Error("Candle limit must be between 20 and 500.");
  const url = new URL("https://api.twelvedata.com/time_series");
  url.searchParams.set("symbol", symbol.trim());
  url.searchParams.set("interval", TWELVEDATA_INTERVALS[timeframe]);
  url.searchParams.set("outputsize", String(limit));
  url.searchParams.set("timezone", "UTC");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await request(url.toString(), {
      method: "GET",
      headers: { accept: "application/json", authorization: "apikey " + apiKey },
      signal: controller.signal
    });
    if (!response.ok) throw new Error(`Twelve Data returned HTTP ${response.status}.`);
    const raw: unknown = await response.json();
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("Twelve Data returned an invalid response.");
    const data = raw as Record<string, unknown>;
    if (data.status === "error") throw new Error(typeof data.message === "string" ? data.message.slice(0, 180) : "Twelve Data rejected the market-data request.");
    if (!Array.isArray(data.values) || data.values.length < 20 || data.values.length > 500) throw new Error("Twelve Data returned an incomplete candle series.");
    const candles: Candle[] = [];
    for (const row of data.values) {
      if (!row || typeof row !== "object" || Array.isArray(row)) throw new Error("Twelve Data returned malformed candle data.");
      const item = row as Record<string, unknown>;
      const timestamp = typeof item.datetime === "string" ? Date.parse(item.datetime.endsWith("Z") ? item.datetime : item.datetime + "Z") : NaN;
      const candle = { timestamp, open: Number(item.open), high: Number(item.high), low: Number(item.low), close: Number(item.close), volume: item.volume === undefined || item.volume === null ? 0 : Number(item.volume) };
      if (!Number.isSafeInteger(candle.timestamp) ||
          ![candle.open,candle.high,candle.low,candle.close].every(n => Number.isFinite(n) && n > 0) ||
          !Number.isFinite(candle.volume) || candle.volume < 0 ||
          candle.high < Math.max(candle.open,candle.close,candle.low) ||
          candle.low > Math.min(candle.open,candle.close,candle.high)) throw new Error("Twelve Data returned invalid OHLCV values.");
      candles.push(candle);
    }
    candles.sort((a,b)=>a.timestamp-b.timestamp);
    for(let i=1;i<candles.length;i++) if(candles[i].timestamp<=candles[i-1].timestamp) throw new Error("Twelve Data returned duplicate or unordered candle timestamps.");
    return {
      provider: "Twelve Data",
      market,
      symbol: symbol.trim().toUpperCase(),
      timeframe,
      fetchedAt: new Date().toISOString(),
      candles,
      sourceUrl: "https://api.twelvedata.com/time_series",
      verifiedByProvider: true
    };
  } finally {
    clearTimeout(timeout);
  }
}
