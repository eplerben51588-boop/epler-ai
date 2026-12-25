import { describe, expect, it } from "vitest";
import worker from "./index";

describe("Bybit testnet endpoint routing",()=>{
  it.each([
    "/api/bybit-testnet/balances?credentialId=00000000-0000-4000-8000-000000000000",
    "/api/bybit-testnet/instrument?symbol=BTCUSDT"
  ])("forwards %s to the private testnet handler",async(path)=>{
    const response=await worker.fetch(new Request("https://epler.test"+path),{} as never);
    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({error:"Testnet order storage is not configured."});
  });
});
