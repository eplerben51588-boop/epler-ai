/**
 * Isolated Bybit testnet-only Spot limit-order adapter.
 * No production hostname, user-supplied URL, market order, withdrawal, or transfer path exists here.
 * This module is intentionally not wired to a public API route until testnet credentials have
 * their own isolated vault and the owner-facing testnet confirmation UI is complete.
 */
export type BybitTestnetCredentials = { apiKey: string; apiSecret: string };
export type BybitTestnetLimitOrder = {
  symbol: string;
  side: "Buy" | "Sell";
  quantity: string;
  limitPrice: string;
  orderLinkId: string;
};
export type BybitTestnetOrderResult = {
  orderId: string;
  orderLinkId: string;
  status: string;
  testnet: true;
};
type FetchLike = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
const TESTNET_ORIGIN = "https://api-testnet.bybit.com";
const ORDER_PATH = "/v5/order/create";
const RECV_WINDOW = "5000";
const MAX_RESPONSE_BYTES = 32 * 1024;

function decimal(value: string): boolean {
  return /^(?:0|[1-9]\d{0,11})(?:\.\d{1,12})?$/.test(value) && Number.isFinite(Number(value)) && Number(value) > 0;
}
export function validateBybitTestnetLimitOrder(value: BybitTestnetLimitOrder): void {
  if (!/^[A-Z0-9]{5,24}$/.test(value.symbol) ||
      (value.side !== "Buy" && value.side !== "Sell") ||
      !decimal(value.quantity) || !decimal(value.limitPrice) ||
      !/^[A-Za-z0-9_-]{8,36}$/.test(value.orderLinkId)) {
    throw new Error("A valid Spot symbol, side, positive quantity and price, and unique orderLinkId are required.");
  }
}
async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message)));
  return Array.from(signature, byte => byte.toString(16).padStart(2, "0")).join("");
}
async function readJson(response: Response): Promise<Record<string, unknown>> {
  const declared = Number(response.headers.get("content-length") || "0");
  if (declared > MAX_RESPONSE_BYTES || !response.body) throw new Error("Bybit testnet returned an invalid response.");
  const reader = response.body.getReader(), chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_RESPONSE_BYTES) { await reader.cancel(); throw new Error("Bybit testnet response was too large."); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size); let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  const parsed: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes));
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Bybit testnet response was invalid.");
  return parsed as Record<string, unknown>;
}
export async function submitBybitTestnetLimitOrder(
  credentials: BybitTestnetCredentials,
  order: BybitTestnetLimitOrder,
  request: FetchLike = fetch
): Promise<BybitTestnetOrderResult> {
  if (!credentials || typeof credentials.apiKey !== "string" || credentials.apiKey.length < 8 ||
      typeof credentials.apiSecret !== "string" || credentials.apiSecret.length < 16) {
    throw new Error("A valid dedicated Bybit testnet key and secret are required.");
  }
  validateBybitTestnetLimitOrder(order);
  const body = JSON.stringify({
    category: "spot",
    symbol: order.symbol,
    side: order.side,
    orderType: "Limit",
    qty: order.quantity,
    price: order.limitPrice,
    timeInForce: "GTC",
    orderLinkId: order.orderLinkId
  });
  const timestamp = String(Date.now());
  const signature = await hmacHex(credentials.apiSecret, timestamp + credentials.apiKey + RECV_WINDOW + body);
  // Fixed literal testnet origin. Never accept an origin, endpoint, or environment from request data.
  const response = await request(TESTNET_ORIGIN + ORDER_PATH, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "X-BAPI-API-KEY": credentials.apiKey,
      "X-BAPI-TIMESTAMP": timestamp,
      "X-BAPI-RECV-WINDOW": RECV_WINDOW,
      "X-BAPI-SIGN": signature,
      "X-BAPI-SIGN-TYPE": "2",
      accept: "application/json"
    },
    body,
    redirect: "error",
    signal: AbortSignal.timeout(10000)
  });
  const payload = await readJson(response);
  if (!response.ok || payload.retCode !== 0 || !payload.result || typeof payload.result !== "object") {
    throw new Error("Bybit testnet rejected the order. No production order was attempted.");
  }
  const result = payload.result as Record<string, unknown>;
  if (typeof result.orderId !== "string" || typeof result.orderLinkId !== "string" ||
      result.orderLinkId !== order.orderLinkId) {
    throw new Error("Bybit testnet did not return a verifiable order identity.");
  }
  return {
    orderId: result.orderId,
    orderLinkId: result.orderLinkId,
    status: "accepted",
    testnet: true
  };
}
