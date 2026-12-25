import { describe, expect, it } from "vitest";
import { fetchPublicMarketCandles } from "./market-data";
const row=(i:number)=>[1_800_000_000_000+i*60_000,"100","102","99","101","12"];
describe("public market feed adapter",()=>{
 it("parses Binance-format spot candles and marks provider provenance",async()=>{
  const result=await fetchPublicMarketCandles("crypto","BTCUSDT","1h",20,async()=>new Response(JSON.stringify(Array.from({length:20},(_,i)=>row(i))),{status:200}));
  expect(result.candles).toHaveLength(20); expect(result.provider).toContain("Binance"); expect(result.verifiedByProvider).toBe(true);
 });
 it("rejects unsupported market classes rather than fabricating feeds",async()=>{
  await expect(fetchPublicMarketCandles("stock","AAPL","1d",20)).rejects.toThrow("currently implemented for Binance spot crypto only");
 });
 it("rejects malformed provider responses",async()=>{
  await expect(fetchPublicMarketCandles("crypto","BTCUSDT","1h",20,async()=>new Response(JSON.stringify([row(1)]),{status:200}))).rejects.toThrow("invalid candle series");
 });
});

describe("Twelve Data market feed adapter",()=>{
 it("normalizes descending provider candles into chronological OHLCV",async()=>{
  const payload={meta:{symbol:"AAPL"},values:Array.from({length:20},(_,i)=>({datetime:new Date(Date.UTC(2026,0,20-i)).toISOString().slice(0,10),open:"100",high:"102",low:"99",close:"101",volume:"500"}))};
  const result=await (await import("./market-data")).fetchTwelveDataCandles("stock","AAPL","1d",20,"test-key",async()=>new Response(JSON.stringify(payload),{status:200}));
  expect(result.candles).toHaveLength(20); expect(result.candles[0].timestamp).toBeLessThan(result.candles[19].timestamp); expect(result.market).toBe("stock");
 });
 it("fails closed for missing keys and provider error payloads",async()=>{
  const {fetchTwelveDataCandles}=await import("./market-data");
  await expect(fetchTwelveDataCandles("forex","EUR/USD","1h",20,"")).rejects.toThrow("API key is not configured");
  await expect(fetchTwelveDataCandles("forex","EUR/USD","1h",20,"test",async()=>new Response(JSON.stringify({status:"error",message:"Invalid API key"}),{status:200}))).rejects.toThrow("Invalid API key");
 });
});
