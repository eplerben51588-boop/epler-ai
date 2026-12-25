import { describe, expect, it } from "vitest";
import { assertCoinsSpotTradingKey, validateCoinsphLimitOrder } from "./coinsph-trading";

describe("Coins.ph Spot trading key scope", () => {
  it("requires exactly the enabled Spot and Account permissions", () => {
    expect(() => assertCoinsSpotTradingKey({ apiKey: "spot-key", status: "ENABLE", apiType: ["Enable Spot", "Enable Account"] }, "spot-key")).not.toThrow();
    expect(() => assertCoinsSpotTradingKey({ apiKey: "spot-key", status: "ENABLE", apiType: ["Enable Spot"] }, "spot-key")).toThrow(/Spot and Account/i);
  });
  it("rejects disabled keys, read-only keys, and any wallet, fiat, or convert permissions", () => {
    for (const row of [
      { apiKey: "spot-key", status: "DISABLE", apiType: ["Enable Spot"] },
      { apiKey: "spot-key", status: "ENABLE", apiType: ["Read only"] },
      { apiKey: "spot-key", status: "ENABLE", apiType: ["Enable Spot", "Enable Account", "Enable Crypto Wallet"] },
      { apiKey: "spot-key", status: "ENABLE", apiType: ["Enable Spot", "Enable Account", "Enable Fiat"] },
      { apiKey: "spot-key", status: "ENABLE", apiType: ["Enable Spot", "Enable Account", "Enable Convert"] }
    ]) expect(() => assertCoinsSpotTradingKey(row, "spot-key")).toThrow(/Spot and Account/i);
  });
  it("rejects a different key record", () => {
    expect(() => assertCoinsSpotTradingKey({ apiKey: "other", status: "ENABLE", apiType: ["Enable Spot"] }, "spot-key")).toThrow();
  });
});

describe("Coins.ph limit order validation", () => {
  it("accepts bounded BUY and SELL limit orders", () => {
    expect(validateCoinsphLimitOrder({ symbol: "BTC PHP", side: "BUY", quantity: "0.001", price: "5000000" }).ok).toBe(false);
    expect(validateCoinsphLimitOrder({ symbol: "BTCPHP", side: "BUY", quantity: "0.001", price: "5000000" }).ok).toBe(true);
    expect(validateCoinsphLimitOrder({ symbol: "ETHPHP", side: "SELL", quantity: "0.25", price: "150000" }).ok).toBe(true);
  });
  it("rejects market orders, malformed decimals, invalid symbols, and excessive notional", () => {
    expect(validateCoinsphLimitOrder({ symbol: "BTCUSDT", side: "MARKET", quantity: "1", price: "100" }).ok).toBe(false);
    expect(validateCoinsphLimitOrder({ symbol: "BTCUSDT", side: "BUY", quantity: "1e5", price: "100" }).ok).toBe(false);
    expect(validateCoinsphLimitOrder({ symbol: "BTCUSDT", side: "BUY", quantity: "100000", price: "100" }).ok).toBe(false);
    expect(validateCoinsphLimitOrder({ symbol: "BAD!", side: "BUY", quantity: "1", price: "100" }).ok).toBe(false);
  });
});
