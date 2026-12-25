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
