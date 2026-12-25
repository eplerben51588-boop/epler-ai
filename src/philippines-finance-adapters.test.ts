import { describe, expect, it } from "vitest";
import { getPhilippinesFinanceCapability } from "./philippines-finance-adapters";

describe("Maya and GCash partner adapter contracts", () => {
  it("keeps consumer crypto trading disabled until an official API is documented", () => {
    expect(getPhilippinesFinanceCapability("maya", "consumer_crypto_trade").executable).toBe(false);
    expect(getPhilippinesFinanceCapability("gcash", "consumer_crypto_trade").executable).toBe(false);
    expect(getPhilippinesFinanceCapability("maya", "consumer_crypto_trade").status).toBe("not_publicly_documented");
    expect(getPhilippinesFinanceCapability("gcash", "consumer_crypto_trade").status).toBe("not_publicly_documented");
  });
  it("distinguishes partner merchant products from consumer crypto trading", () => {
    expect(getPhilippinesFinanceCapability("maya", "merchant_payments").status).toBe("public_api_documented_partner_only");
    expect(getPhilippinesFinanceCapability("gcash", "merchant_payments").status).toBe("public_api_documented_partner_only");
    expect(getPhilippinesFinanceCapability("maya", "merchant_payments").executable).toBe(false);
    expect(getPhilippinesFinanceCapability("gcash", "merchant_payments").executable).toBe(false);
  });
});
