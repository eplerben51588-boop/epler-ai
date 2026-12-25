import { describe, expect, it, vi } from "vitest";
import { submitBybitTestnetLimitOrder, validateBybitTestnetLimitOrder, validateBybitTestnetInstrumentOrder, getBybitTestnetInstrument, getBybitTestnetBalances, getBybitTestnetOrderStatus, cancelBybitTestnetOrder } from "./bybit-testnet-orders";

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

describe("Bybit testnet exchange rule checks", () => {
  const instrument = {
    symbol:"BTCUSDT",status:"Trading",baseCoin:"BTC",quoteCoin:"USDT",
    minOrderQty:"0.001",maxOrderQty:"10",qtyStep:"0.001",tickSize:"0.1",minOrderAmt:"5"
  };
  it("rejects quantity and price that do not match exchange increments",()=>{
    expect(()=>validateBybitTestnetInstrumentOrder(order,instrument)).not.toThrow();
    expect(()=>validateBybitTestnetInstrumentOrder({...order,quantity:"0.0015"},instrument)).toThrow(/step\/tick/i);
    expect(()=>validateBybitTestnetInstrumentOrder({...order,limitPrice:"50000.05"},instrument)).toThrow(/step\/tick/i);
  });
  it("rejects inactive symbols and out-of-range quantities",()=>{
    expect(()=>validateBybitTestnetInstrumentOrder({...order,quantity:"0.0005"},instrument)).toThrow(/outside exchange limits/i);
    expect(()=>validateBybitTestnetInstrumentOrder(order,{...instrument,status:"Closed"})).toThrow(/not currently tradable/i);
  });
  it("fetches instrument metadata only from the fixed testnet host",async()=>{
    const request=vi.fn(async(url:RequestInfo|URL,init?:RequestInit)=>{
      expect(String(url)).toBe("https://api-testnet.bybit.com/v5/market/instruments-info?category=spot&symbol=BTCUSDT");
      expect(init?.redirect).toBe("error");
      return Response.json({retCode:0,result:{list:[{symbol:"BTCUSDT",status:"Trading",baseCoin:"BTC",quoteCoin:"USDT",lotSizeFilter:{minOrderQty:"0.001",maxOrderQty:"10",qtyStep:"0.001",minOrderAmt:"5"},priceFilter:{tickSize:"0.1"}}]}});
    });
    const result=await getBybitTestnetInstrument("BTCUSDT",request);
    expect(result.qtyStep).toBe("0.001");
    expect(request).toHaveBeenCalledTimes(1);
  });
});

describe("Bybit testnet account and order lifecycle readers",()=>{
 it("reads Unified wallet balances only from the fixed testnet API",async()=>{
  const request=vi.fn(async(url:RequestInfo|URL,init?:RequestInit)=>{
   expect(String(url)).toMatch(/^https:\/\/api-testnet\.bybit\.com\/v5\/account\/wallet-balance\?accountType=UNIFIED$/);
   expect(new Headers(init?.headers).get("X-BAPI-API-KEY")).toBe(credentials.apiKey);
   expect(init?.redirect).toBe("error");
   return Response.json({retCode:0,result:{list:[{coin:[{coin:"USDT",walletBalance:"120.00",locked:"20.00",availableToWithdraw:"100.00"}]}]}});
  });
  const result=await getBybitTestnetBalances(credentials,request);
  expect(result).toEqual([{coin:"USDT",walletBalance:"120.00",locked:"20.00",availableToWithdraw:"100.00"}]);
 });
 it("requests cancellation only on the fixed testnet endpoint and verifies identity",async()=>{
  const request=vi.fn(async(url:RequestInfo|URL,init?:RequestInit)=>{
   expect(String(url)).toBe("https://api-testnet.bybit.com/v5/order/cancel");
   expect(init?.method).toBe("POST");expect(init?.redirect).toBe("error");
   expect(JSON.parse(String(init?.body))).toEqual({category:"spot",symbol:"BTCUSDT",orderLinkId:order.orderLinkId});
   return Response.json({retCode:0,result:{orderId:"test-order-id",orderLinkId:order.orderLinkId}});
  });
  await expect(cancelBybitTestnetOrder(credentials,order.symbol,order.orderLinkId,request)).resolves.toEqual({orderId:"test-order-id",orderLinkId:order.orderLinkId,status:"cancel_requested"});
 });
 it("rejects cancellation when Bybit does not confirm the same order identity",async()=>{
  await expect(cancelBybitTestnetOrder(credentials,order.symbol,order.orderLinkId,async()=>Response.json({retCode:0,result:{orderId:"different",orderLinkId:"other-link"}}))).rejects.toThrow(/did not confirm/i);
 });
 it("checks open orders then historical orders using the same order link ID",async()=>{
  const request=vi.fn()
   .mockResolvedValueOnce(Response.json({retCode:0,result:{list:[]}}))
   .mockResolvedValueOnce(Response.json({retCode:0,result:{list:[{orderId:"test-order-id",orderLinkId:order.orderLinkId,orderStatus:"Filled",cumExecQty:"0.001",avgPrice:"50000"}]}}));
  const state=await getBybitTestnetOrderStatus(credentials,order.orderLinkId,request);
  expect(state.orderStatus).toBe("Filled");expect(request).toHaveBeenCalledTimes(2);
  expect(String(request.mock.calls[1][0])).toContain("/v5/order/history?");
 });
});
