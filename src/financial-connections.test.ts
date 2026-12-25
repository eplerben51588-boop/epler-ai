import { describe, expect, it } from "vitest";
import { assertBinanceReadOnly, assertBybitReadOnly, hmacHex } from "./financial-connections";

describe("financial API credential safeguards", () => {
  it("uses the standard HMAC-SHA256 signing primitive", async () => {
    await expect(hmacHex("key", "The quick brown fox jumps over the lazy dog"))
      .resolves.toBe("f7bc83f430538424b13298e6aa6fb143ef4d59a14946175997479dbc2d1a3cd8");
  });

  it("accepts a Binance key with read access and no write capabilities", () => {
    expect(() => assertBinanceReadOnly({
      enableReading: true, enableWithdrawals: false, enableInternalTransfer: false,
      permitsUniversalTransfer: false, enableMargin: false, enableFutures: false,
      enableVanillaOptions: false, enableSpotAndMarginTrading: false,
      enablePortfolioMarginTrading: false, enableFixApiTrade: false
    })).not.toThrow();
  });

  it("rejects Binance keys with trading, withdrawal, or transfer permissions", () => {
    expect(() => assertBinanceReadOnly({ enableReading: true, enableSpotAndMarginTrading: true }))
      .toThrow(/trading|transfer|withdrawal/i);
    expect(() => assertBinanceReadOnly({ enableReading: true, enableWithdrawals: true }))
      .toThrow(/trading|transfer|withdrawal/i);
    expect(() => assertBinanceReadOnly({ enableReading: false })).toThrow(/read/i);
  });

  it("accepts a Bybit key explicitly marked read-only", () => {
    expect(assertBybitReadOnly({ retCode: 0, result: { readOnly: 1, userID: "12345", permissions: { Spot: [], Wallet: [] } } }))
      .toBe("12345");
  });

  it("rejects Bybit read-write keys and explicit write scopes", () => {
    expect(() => assertBybitReadOnly({ retCode: 0, result: { readOnly: 0, userID: "12345" } })).toThrow(/read-only/i);
    expect(() => assertBybitReadOnly({ retCode: 0, result: { readOnly: 1, userID: "12345", permissions: { Spot: ["SpotTrade"] } } }))
      .toThrow(/trading|transfer|withdrawal/i);
    expect(() => assertBybitReadOnly({ retCode: 10001, result: { readOnly: 1, userID: "12345" } })).toThrow(/read-only/i);
  });
});
