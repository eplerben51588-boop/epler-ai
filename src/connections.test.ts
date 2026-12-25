import { describe, expect, it } from "vitest";
import { getOAuthTokenExpiry, getFinancialProviderReadiness, isValidOAuthProviderConfig, readBoundedOAuthJson, revokeOAuthTokens, supportsGenericOAuthFlow } from "./connections";

const valid = {
  clientId: "test-client",
  clientSecret: "test-secret",
  authorizeUrl: "https://identity.example.test/oauth/authorize",
  tokenUrl: "https://identity.example.test/oauth/token",
  userInfoUrl: "https://identity.example.test/oauth/userinfo",
  scopes: ["profile", "email"]
};

describe("OAuth provider configuration validation", () => {
  it("accepts a standard HTTPS OAuth provider configuration", () => {
    expect(isValidOAuthProviderConfig(valid)).toBe(true);
  });

  it("rejects insecure HTTP endpoints", () => {
    expect(isValidOAuthProviderConfig({ ...valid, tokenUrl: "http://identity.example.test/token" })).toBe(false);
  });

  it("rejects endpoint URLs containing embedded credentials", () => {
    expect(isValidOAuthProviderConfig({ ...valid, userInfoUrl: "https://user:pass@identity.example.test/me" })).toBe(false);
  });

  it("accepts an explicitly configured RFC 7009 revocation endpoint", () => {
    expect(isValidOAuthProviderConfig({ ...valid, revocationUrl: "https://identity.example.test/oauth/revoke" })).toBe(true);
  });

  it("rejects an insecure revocation endpoint", () => {
    expect(isValidOAuthProviderConfig({ ...valid, revocationUrl: "http://identity.example.test/revoke" })).toBe(false);
  });

  it("rejects endpoint fragments", () => {
    expect(isValidOAuthProviderConfig({ ...valid, authorizeUrl: "https://identity.example.test/authorize#fragment" })).toBe(false);
  });

  it("rejects empty or excessive scope lists", () => {
    expect(isValidOAuthProviderConfig({ ...valid, scopes: [] })).toBe(false);
    expect(isValidOAuthProviderConfig({ ...valid, scopes: Array.from({ length: 31 }, (_, i) => "scope-" + i) })).toBe(false);
  });

  it("rejects blank scope names and overlong client credentials", () => {
    expect(isValidOAuthProviderConfig({ ...valid, scopes: [" "] })).toBe(false);
    expect(isValidOAuthProviderConfig({ ...valid, clientSecret: "x".repeat(4001) })).toBe(false);
  });

  it("accepts a bounded provider-specific account limit", () => {
    expect(isValidOAuthProviderConfig({ ...valid, maxAccounts: 5 })).toBe(true);
    expect(isValidOAuthProviderConfig({ ...valid, maxAccounts: 0 })).toBe(false);
    expect(isValidOAuthProviderConfig({ ...valid, maxAccounts: 101 })).toBe(false);
    expect(isValidOAuthProviderConfig({ ...valid, maxAccounts: 2.5 })).toBe(false);
  });
});

describe("provider-side OAuth token revocation", () => {
  it("revokes both refresh and access tokens independently", async () => {
    const submitted: string[] = [];
    const request: typeof fetch = async (_input, init) => {
      submitted.push(new URLSearchParams(String(init?.body)).get("token") || "");
      return new Response(null, { status: 200 });
    };
    await expect(revokeOAuthTokens("https://identity.example.test/revoke", "client", "secret", ["refresh-token", "access-token"], request)).resolves.toBe(true);
    expect(submitted).toEqual(["refresh-token", "access-token"]);
  });

  it("deduplicates repeated tokens and rejects oversized values", async () => {
    const submitted: string[] = [];
    const request: typeof fetch = async (_input, init) => {
      submitted.push(new URLSearchParams(String(init?.body)).get("token") || "");
      return new Response(null, { status: 200 });
    };
    await expect(revokeOAuthTokens("https://identity.example.test/revoke", "client", "secret", ["same", "same", "x".repeat(20001)], request)).resolves.toBe(true);
    expect(submitted).toEqual(["same"]);
  });

  it("reports partial provider failures without skipping the other token", async () => {
    let calls = 0;
    const request: typeof fetch = async () => {
      calls++;
      return new Response(null, { status: calls === 1 ? 503 : 200 });
    };
    await expect(revokeOAuthTokens("https://identity.example.test/revoke", "client", "secret", ["refresh", "access"], request)).resolves.toBe(false);
    expect(calls).toBe(2);
  });

  it("fails closed on network errors and when no usable token exists", async () => {
    const request: typeof fetch = async () => { throw new Error("network unavailable"); };
    await expect(revokeOAuthTokens("https://identity.example.test/revoke", "client", "secret", ["token"], request)).resolves.toBe(false);
    await expect(revokeOAuthTokens("https://identity.example.test/revoke", "client", "secret", ["", "x".repeat(20001)], request)).resolves.toBe(false);
  });
});

describe("OAuth token expiry validation", () => {
  it("converts a valid lifetime to an ISO timestamp", () => {
    expect(getOAuthTokenExpiry(3600, 0)).toBe("1970-01-01T01:00:00.000Z");
  });

  it("preserves providers that omit expiry", () => {
    expect(getOAuthTokenExpiry(undefined, 0)).toBeNull();
  });

  it("rejects invalid, non-finite, negative, and excessive lifetimes", () => {
    for (const value of [0, -1, NaN, Infinity, "3600", 315360001]) {
      expect(() => getOAuthTokenExpiry(value, 0)).toThrow("Invalid token expiry");
    }
  });
});

describe("bounded OAuth response parsing", () => {
  it("accepts a small JSON object", async () => {
    const response = new Response(JSON.stringify({ access_token: "token" }), {
      headers: { "content-type": "application/json" }
    });
    await expect(readBoundedOAuthJson(response)).resolves.toEqual({ access_token: "token" });
  });

  it("rejects a response larger than the configured limit", async () => {
    const response = new Response(JSON.stringify({ data: "x".repeat(100) }));
    await expect(readBoundedOAuthJson(response, 32)).rejects.toThrow("too large");
  });

  it("rejects arrays and malformed JSON", async () => {
    await expect(readBoundedOAuthJson(new Response("[1,2,3]"))).rejects.toThrow("JSON object");
    await expect(readBoundedOAuthJson(new Response("{"))).rejects.toThrow();
  });

  it("rejects an oversized declared content length before reading", async () => {
    const response = new Response("{}", { headers: { "content-length": "9999" } });
    await expect(readBoundedOAuthJson(response, 100)).rejects.toThrow("too large");
  });
});


describe("financial provider authorization isolation", () => {
  it("keeps financial providers out of the generic OAuth adapter", () => {
    for (const provider of ["coinsph", "maya", "gcash", "binance", "bybit", "okx", "kraken", "coinbase", "interactive-brokers", "etoro"]) {
      expect(supportsGenericOAuthFlow(provider)).toBe(false);
    }
  });
  it("continues to allow the generic OAuth adapter for catalog providers", () => {
    expect(supportsGenericOAuthFlow("gmail")).toBe(true);
    expect(supportsGenericOAuthFlow("instagram")).toBe(true);
  });
  it("rejects unknown provider identifiers", () => {
    expect(supportsGenericOAuthFlow("unknown-service")).toBe(false);
  });
});

describe("financial provider readiness declarations", () => {
  it("declares Coins.ph read-only balances and Spot order preflight, with live execution gated", () => {
    const providers = getFinancialProviderReadiness();
    expect(providers.find(provider => provider.provider === "coinsph")).toMatchObject({
      status: "spot_trading_preflight_available",
      connectionMode: "spot_api_key",
      supportedScopes: ["balances", "trade_prepare"]
    });
  });

  it("keeps Maya and GCash unavailable until official partner APIs are approved and implemented", () => {
    const providers = getFinancialProviderReadiness();
    for (const providerId of ["maya", "gcash"]) {
      expect(providers.find(provider => provider.provider === providerId)).toMatchObject({
        status: "official_partner_integration_required",
        connectionMode: "official_partner_authorization",
        supportedScopes: []
      });
    }
  });

  it("does not enable live trading, transfers, or withdrawals for Coins.ph", () => {
    const coins = getFinancialProviderReadiness().find(provider => provider.provider === "coinsph");
    expect(coins?.supportedScopes).toEqual(["balances", "trade_prepare"]);
    expect(coins?.explanation).toMatch(/live submission remains feature-flagged off/i);
  });
});
