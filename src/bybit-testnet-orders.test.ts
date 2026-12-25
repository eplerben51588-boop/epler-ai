import { describe, expect, it, vi } from "vitest";
import { submitBybitTestnetLimitOrder, validateBybitTestnetLimitOrder } from "./bybit-testnet-orders";

const credentials = { apiKey: "testnet-api-key-123", apiSecret: "testnet-secret-value-123456" };
const order = { symbol: "BTCUSDT", side: "Buy" as const, quantity: "0.001", limitPrice: "50000", orderLinkId: "epler-test-000001" };

describe("Bybit testnet Spot limit adapter", () => {
  it("validates positive decimal quantities and limit prices", () => {
    expect(() => validateBybitTestnetLimitOrder(order)).not.toThrow();
    expect(() => validateBybitTestnetLimitOrder({ ...order, quantity: "0" })).toThrow();
    expect(() => validateBybitTestnetLimitOrder({ ...order, limitPrice: "NaN" })).toThrow();
    expect(() => validateBybitTestnetLimitOrder({ ...order, orderLinkId: "x" })).toThrow();
  });
  it("posts only to the fixed Bybit testnet hostname with a Spot limit order", async () => {
    const request = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      expect(String(url)).toBe("https://api-testnet.bybit.com/v5/order/create");
      expect(init?.method).toBe("POST");
      const sent = JSON.parse(String(init?.body));
      expect(sent.category).toBe("spot");
      expect(sent.orderType).toBe("Limit");
      expect(sent.timeInForce).toBe("GTC");
      return Response.json({ retCode: 0, result: { orderId: "test-order-id", orderLinkId: order.orderLinkId } });
    });
    const result = await submitBybitTestnetLimitOrder(credentials, order, request);
    expect(result).toEqual({ orderId: "test-order-id", orderLinkId: order.orderLinkId, status: "accepted", testnet: true });
    expect(request).toHaveBeenCalledTimes(1);
  });
  it("does not follow redirects to a production hostname", async () => {
    const request = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      expect(init?.redirect).toBe("error");
      return new Response(null, { status: 302, headers: { location: "https://api.bybit.com/v5/order/create" } });
    });
    await expect(submitBybitTestnetLimitOrder(credentials, order, request)).rejects.toThrow();
  });
  it("rejects provider errors and malformed order identities", async () => {
    await expect(submitBybitTestnetLimitOrder(credentials, order, async () =>
      Response.json({ retCode: 10001, retMsg: "invalid" }))).rejects.toThrow(/testnet rejected/i);
    await expect(submitBybitTestnetLimitOrder(credentials, order, async () =>
      Response.json({ retCode: 0, result: { orderId: "x", orderLinkId: "different-id" } }))).rejects.toThrow(/verifiable order identity/i);
  });
  it("never accepts a production URL or a caller-selected endpoint", async () => {
    const malicious = { ...order, endpoint: "https://api.bybit.com" } as typeof order;
    const request = vi.fn(async (url: RequestInfo | URL) => {
      expect(String(url)).toMatch(/^https:\/\/api-testnet\.bybit\.com\//);
      return Response.json({ retCode: 0, result: { orderId: "test-order-id", orderLinkId: order.orderLinkId } });
    });
    await submitBybitTestnetLimitOrder(credentials, malicious, request);
    expect(request).toHaveBeenCalledTimes(1);
  });
});
