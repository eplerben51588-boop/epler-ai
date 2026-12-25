import { describe, expect, it } from "vitest";
import { buildMarketSignal, validateMarketWatch } from "./market-alerts";
import type { MarketAnalysis } from "./market-intelligence";
function analysis(timeframe:string,bias:"bullish"|"bearish"|"mixed"="bullish"):MarketAnalysis{
 const bullish=bias==="bullish";
 return{
  market:"crypto",symbol:"BTCUSDT",timeframe,barsAnalyzed:100,latestBarAt:"2026-12-25T12:00:00.000Z",
  indicators:{ema20:101,ema50:99,rsi14:60,atr14:1.5,averageVolume20:100,latestVolumeRatio:2},
  structure:{bias,latestClose:110,recentHigh:110.1,recentLow:98},
  latestCandle:{bodyPercent:70,upperWickPercent:10,lowerWickPercent:20,pattern:"none"},
  observations:[],limitations:[],decision:"no_trade",executionEnabled:false
 };
}
describe("market alert setup scoring",()=>{
 it("creates a high-score watch alert only when short and long timeframe directions align",()=>{
  const signal=buildMarketSignal(analysis("1h"),analysis("4h"));
  expect(signal?.direction).toBe("buy_watch");
  expect(signal?.score).toBeGreaterThanOrEqual(75);
  expect(signal?.summary.limitations).toContain("This is a technical watch alert, not a prediction or guaranteed trade.");
  expect(signal?.summary.confirmation).toBe("1h and 4h trend structure align");
  expect(buildMarketSignal(analysis("15m"),analysis("4h"))?.summary.confirmation)
    .toBe("15m and 4h trend structure align");
 });
 it("does not alert when timeframe trends conflict",()=>{
  expect(buildMarketSignal(analysis("1h","bullish"),analysis("4h","bearish"))).toBeNull();
 });
 it("does not alert when setup quality is weak",()=>{
  const weak=analysis("1h");weak.indicators.latestVolumeRatio=0.5;weak.indicators.rsi14=82;weak.structure.recentHigh=120;
  expect(buildMarketSignal(weak,analysis("4h"))).toBeNull();
 });
});
describe("market alert watch validation",()=>{
 it("accepts crypto, listed memecoin, stocks, forex and commodity watch symbols",()=>{
  for(const value of [
   {market:"crypto",symbol:"BTCUSDT"},
   {market:"memecoin",symbol:"PEPEUSDT"},
   {market:"stock",symbol:"AAPL"},
   {market:"forex",symbol:"EUR/USD"},
   {market:"commodity",symbol:"XAU/USD"}
  ])expect(validateMarketWatch(value).ok).toBe(true);
 });
 it("rejects unsupported symbols, timeframes and market types",()=>{
  expect(validateMarketWatch({market:"forex",symbol:"EURUSD"}).ok).toBe(false);
  expect(validateMarketWatch({market:"crypto",symbol:"PEPEUSDT",timeframe:"1m"}).ok).toBe(false);
  expect(validateMarketWatch({market:"nft",symbol:"BTCUSDT"}).ok).toBe(false);
 });
});
