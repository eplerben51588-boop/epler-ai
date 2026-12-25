import { describe, expect, it } from "vitest";
import { runBacktest, validateBacktestInput } from "./trading-lab";
function sample(n=180) { return Array.from({length:n},(_,i)=>{ const close=100+Math.sin(i/8)*8+i*.03; return {timestamp:1_800_000_000_000+i*60_000,open:close-.2,high:close+.8,low:close-.8,close,volume:1000+i}; }); }
describe("trading research lab",()=>{
 it("validates candles and strategy config",()=>{ expect(validateBacktestInput({candles:sample(),config:{fastPeriod:5,slowPeriod:20}}).ok).toBe(true); expect(validateBacktestInput({candles:sample(20)}).ok).toBe(false); });
 it("simulates costs, crossover trades, drawdown and equity",()=>{ const v=validateBacktestInput({candles:sample(),config:{fastPeriod:5,slowPeriod:20,monteCarloRuns:100}}); expect(v.ok).toBe(true); if(!v.ok)return; const r=runBacktest(v.candles,v.config); expect(r.equityCurve.length).toBeGreaterThan(0); expect(r.finalEquity).toBeGreaterThan(0); expect(r.totalFees).toBeGreaterThanOrEqual(0); expect(r.monteCarlo?.runs).toBe(100); });
 it("is deterministic for a fixed Monte Carlo seed",()=>{ const v=validateBacktestInput({candles:sample(),config:{fastPeriod:5,slowPeriod:20,monteCarloRuns:50,seed:123}}); if(!v.ok)throw new Error(v.error); expect(runBacktest(v.candles,v.config).monteCarlo).toEqual(runBacktest(v.candles,v.config).monteCarlo); });
});
