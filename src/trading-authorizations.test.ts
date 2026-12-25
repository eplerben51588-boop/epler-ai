import { describe, expect, it } from "vitest";
import { assertBybitSpotTradeOnly, validateTradeAuthorizationLimits } from "./trading-authorizations";

const permissions = {
  Spot: ["SpotTrade"], ContractTrade: [], Wallet: [], Options: [], Derivatives: [], Exchange: [],
  Earn: [], FiatP2P: [], FiatBitPay: [], FiatConvertBroker: [], BitCard: [], ByXPost: [],
  Affiliate: [], BlockTrade: [], NFT: [], CopyTrading: [], Compliance: [], FiatGlobalPay: []
};
const info = { apiKey: "abcdefgh12345678", readOnly: 0, userID: 123456, permissions };
const now = Date.parse("2026-12-25T12:00:00.000Z");
const validLimits = {
  maxOrderQuote: 25, maxDailyQuote: 100, maxSlippageBps: 30,
  expiresAt: "2026-12-26T12:00:00.000Z"
};

describe("Bybit trade key permission verification", () => {
  it("accepts a verified SpotTrade-only key", () => {
    expect(assertBybitSpotTradeOnly(info, info.apiKey)).toBe("123456");
  });
  it("rejects read-only keys", () => {
    expect(() => assertBybitSpotTradeOnly({ ...info, readOnly: 1 }, info.apiKey)).toThrow(/read\/write/i);
  });
  it("rejects a different key identity", () => {
    expect(() => assertBybitSpotTradeOnly(info, "different-api-key")).toThrow(/identity/i);
  });
  it.each(["Wallet", "ContractTrade", "Options", "Derivatives", "FiatP2P"])("rejects added %s permission", category => {
    const extra = { ...permissions, [category]: ["UnauthorizedPermission"] };
    expect(() => assertBybitSpotTradeOnly({ ...info, permissions: extra }, info.apiKey)).toThrow(/additional/i);
  });
  it("rejects additional Spot permissions", () => {
    expect(() => assertBybitSpotTradeOnly({ ...info, permissions: { ...permissions, Spot: ["SpotTrade", "Other"] } }, info.apiKey)).toThrow(/SpotTrade permission only/i);
  });
  it("rejects incomplete permission maps", () => {
    const incomplete = { ...permissions } as Record<string, string[]>;
    delete incomplete.Wallet;
    expect(() => assertBybitSpotTradeOnly({ ...info, permissions: incomplete }, info.apiKey)).toThrow(/incomplete/i);
  });
});

describe("bounded trade authorization limits", () => {
  it("accepts finite, bounded limits and normalizes expiry", () => {
    const result = validateTradeAuthorizationLimits(validLimits, now);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.maxOrderQuote).toBe(25);
      expect(result.maxDailyQuote).toBe(100);
      expect(result.expiresAt).toBe(validLimits.expiresAt);
    }
  });
  it.each([
    ["zero order cap", { ...validLimits, maxOrderQuote: 0 }],
    ["daily cap below order cap", { ...validLimits, maxDailyQuote: 20 }],
    ["excessive order cap", { ...validLimits, maxOrderQuote: 100001 }],
    ["slippage above maximum", { ...validLimits, maxSlippageBps: 101 }],
    ["fractional slippage", { ...validLimits, maxSlippageBps: 1.5 }],
    ["expired authorization", { ...validLimits, expiresAt: "2026-12-25T11:00:00.000Z" }],
    ["authorization beyond 30 days", { ...validLimits, expiresAt: "2027-02-01T12:00:00.000Z" }]
  ])("rejects %s", (_name, value) => {
    expect(validateTradeAuthorizationLimits(value, now).ok).toBe(false);
  });
});
