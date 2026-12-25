import { describe, expect, it } from "vitest";
import { rankMarketCandidate, validateScanSymbols } from "./market-scanner";
const candles=Array.from({length:60},(_,i)=>{const close=100+i*.3;return{timestamp:1_800_000_000_000+i*60000,open:close-.1,high:close+.4,low:close-.4,close,volume:100+i};});
describe("market scanner",()=>{
 it("ranks research candidates without producing a trade signal",()=>{const r=rankMarketCandidate("BTCUSDT",candles,"1h");expect(r.tradeDecision).toBe("no_trade");expect(r.researchScore).toBeGreaterThanOrEqual(0);});
 it("validates bounded unique symbol lists",()=>{expect(validateScanSymbols("BTCUSDT,ETHUSDT")).toEqual(["BTCUSDT","ETHUSDT"]);expect(validateScanSymbols("BTCUSDT,BTCUSDT")).toBeNull();expect(validateScanSymbols("A,B,C,D,E,F,G,H,I,J,K")).toBeNull();});
});
