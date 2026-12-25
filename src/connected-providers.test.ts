import { describe, expect, it } from "vitest";
import { CONNECTED_PROVIDERS, DEFAULT_ACCOUNT_CAPACITY_TARGET, isConnectedProvider } from "./connected-providers";

describe("connected provider catalog", () => {
  it("covers the services listed in the in-app account hub", () => {
    for (const provider of ["facebook","instagram","threads","tiktok","messenger","whatsapp","telegram","gmail","outlook","shopee","tiktok-shop","lazada","shopify","amazon-seller","ebay","etsy","youtube","pinterest","x","linkedin","coinsph","maya","gcash","binance","bybit","okx","kraken","coinbase","interactive-brokers","etoro"]) {
      expect(isConnectedProvider(provider)).toBe(true);
    }
  });
  it("rejects arbitrary provider identifiers", () => {
    expect(isConnectedProvider("unknown-service")).toBe(false);
    expect(isConnectedProvider("")).toBe(false);
  });
  it("sets three as a target rather than a provider guarantee", () => {
    expect(DEFAULT_ACCOUNT_CAPACITY_TARGET).toBe(3);
    expect(CONNECTED_PROVIDERS.length).toBe(30);
  });
});
