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

export type BybitTestnetInstrument = {
  symbol:string; status:string; baseCoin:string; quoteCoin:string;
  minOrderQty:string; maxOrderQty:string; qtyStep:string;
  tickSize:string; minOrderAmt?:string;
};
export type BybitTestnetBalance = { coin:string; walletBalance:string; locked:string; availableToWithdraw?:string };
async function signedGet(credentials:BybitTestnetCredentials,path:string,query:string,request:FetchLike=fetch):Promise<Record<string,unknown>>{
  const timestamp=String(Date.now()),signature=await hmacHex(credentials.apiSecret,timestamp+credentials.apiKey+RECV_WINDOW+query);
  const response=await request(TESTNET_ORIGIN+path+"?"+query,{method:"GET",headers:{
    "X-BAPI-API-KEY":credentials.apiKey,"X-BAPI-TIMESTAMP":timestamp,
    "X-BAPI-RECV-WINDOW":RECV_WINDOW,"X-BAPI-SIGN":signature,"X-BAPI-SIGN-TYPE":"2",accept:"application/json"
  },redirect:"error",signal:AbortSignal.timeout(10000)});
  const payload=await readJson(response);
  if(!response.ok||payload.retCode!==0)throw new Error("Bybit testnet read request failed.");
  return payload;
}
export async function getBybitTestnetInstrument(symbol:string,request:FetchLike=fetch):Promise<BybitTestnetInstrument>{
  if(!/^[A-Z0-9]{5,24}$/.test(symbol))throw new Error("Invalid Spot symbol.");
  const payload=await signedOrPublicGet("/v5/market/instruments-info","category=spot&symbol="+encodeURIComponent(symbol),request);
  const result=payload.result as Record<string,unknown>|undefined, list=result?.list;
  if(!Array.isArray(list)||!list.length)throw new Error("Spot symbol was not found on Bybit testnet.");
  const item=list[0] as Record<string,unknown>,lot=item.lotSizeFilter as Record<string,unknown>,price=item.priceFilter as Record<string,unknown>;
  if(item.symbol!==symbol||typeof item.status!=="string"||typeof item.baseCoin!=="string"||typeof item.quoteCoin!=="string"||
    typeof lot?.qtyStep!=="string"||typeof lot.minOrderQty!=="string"||typeof lot.maxOrderQty!=="string"||
    typeof price?.tickSize!=="string")throw new Error("Bybit returned incomplete instrument rules.");
  return {symbol,status:item.status,baseCoin:item.baseCoin,quoteCoin:item.quoteCoin,minOrderQty:lot.minOrderQty,maxOrderQty:lot.maxOrderQty,qtyStep:lot.qtyStep,tickSize:price.tickSize,minOrderAmt:typeof lot.minOrderAmt==="string"?lot.minOrderAmt:undefined};
}
async function signedOrPublicGet(path:string,query:string,request:FetchLike):Promise<Record<string,unknown>>{
  // Market metadata is public, so no API key permissions or signature are needed.
  const response=await request(TESTNET_ORIGIN+path+"?"+query,{method:"GET",headers:{accept:"application/json"},redirect:"error",signal:AbortSignal.timeout(10000)});
  const payload=await readJson(response);
  if(!response.ok||payload.retCode!==0)throw new Error("Bybit testnet market metadata unavailable.");
  return payload;
}
export async function getBybitTestnetBalances(credentials:BybitTestnetCredentials,request:FetchLike=fetch):Promise<BybitTestnetBalance[]>{
  const payload=await signedGet(credentials,"/v5/account/wallet-balance","accountType=UNIFIED",request);
  const result=payload.result as Record<string,unknown>|undefined,accounts=result?.list;
  if(!Array.isArray(accounts)||!accounts.length)throw new Error("No Unified testnet wallet balance returned.");
  const coins=(accounts[0] as Record<string,unknown>).coin;
  if(!Array.isArray(coins))throw new Error("Wallet balance response is incomplete.");
  return coins.slice(0,100).map((x)=>{const c=x as Record<string,unknown>;if(typeof c.coin!=="string"||typeof c.walletBalance!=="string"||typeof c.locked!=="string")throw new Error("Invalid wallet balance data.");return {coin:c.coin,walletBalance:c.walletBalance,locked:c.locked,availableToWithdraw:typeof c.availableToWithdraw==="string"?c.availableToWithdraw:undefined};});
}
export async function cancelBybitTestnetOrder(credentials:BybitTestnetCredentials,symbol:string,orderLinkId:string,request:FetchLike=fetch):Promise<{orderId:string;orderLinkId:string;status:"cancel_requested"}>{
 if(!/^[A-Z0-9]{5,24}$/.test(symbol)||!/^[A-Za-z0-9_-]{8,36}$/.test(orderLinkId))throw new Error("Invalid testnet order cancellation identity.");
 const body=JSON.stringify({category:"spot",symbol,orderLinkId});
 const timestamp=String(Date.now()),signature=await hmacHex(credentials.apiSecret,timestamp+credentials.apiKey+RECV_WINDOW+body);
 const response=await request(TESTNET_ORIGIN+"/v5/order/cancel",{method:"POST",headers:{
  "content-type":"application/json","X-BAPI-API-KEY":credentials.apiKey,"X-BAPI-TIMESTAMP":timestamp,
  "X-BAPI-RECV-WINDOW":RECV_WINDOW,"X-BAPI-SIGN":signature,"X-BAPI-SIGN-TYPE":"2",accept:"application/json"
 },body,redirect:"error",signal:AbortSignal.timeout(10000)});
 const payload=await readJson(response),result=payload.result as Record<string,unknown>|undefined;
 if(!response.ok||payload.retCode!==0||result?.orderLinkId!==orderLinkId||typeof result.orderId!=="string")throw new Error("Bybit testnet did not confirm the cancellation request.");
 return {orderId:result.orderId,orderLinkId,status:"cancel_requested"};
}
export async function getBybitTestnetOrderStatus(credentials:BybitTestnetCredentials,orderLinkId:string,request:FetchLike=fetch):Promise<{orderId:string;orderLinkId:string;orderStatus:string;cumExecQty:string;avgPrice:string}>{
  if(!/^[A-Za-z0-9_-]{8,36}$/.test(orderLinkId))throw new Error("Invalid order link ID.");
  const query="category=spot&orderLinkId="+encodeURIComponent(orderLinkId);
  let payload=await signedGet(credentials,"/v5/order/realtime",query,request);
  let result=payload.result as Record<string,unknown>|undefined,list=result?.list;
  if(!Array.isArray(list)||!list.length){
    payload=await signedGet(credentials,"/v5/order/history",query+"&limit=1",request);
    result=payload.result as Record<string,unknown>|undefined;list=result?.list;
  }
  if(!Array.isArray(list)||!list.length)throw new Error("Order status is not available yet.");
  const o=list[0] as Record<string,unknown>;
  if(o.orderLinkId!==orderLinkId||typeof o.orderId!=="string"||typeof o.orderStatus!=="string"||typeof o.cumExecQty!=="string"||typeof o.avgPrice!=="string")throw new Error("Bybit returned an unverifiable order status.");
  return {orderId:o.orderId,orderLinkId,orderStatus:o.orderStatus,cumExecQty:o.cumExecQty,avgPrice:o.avgPrice};
}
function decimalPlaces(value:string):number{return (value.split(".")[1]||"").length;}
function isMultipleOfStep(value:string,step:string):boolean{
  const scale=Math.max(decimalPlaces(value),decimalPlaces(step));
  const factor=10n**BigInt(scale);
  const toInt=(v:string)=>{const [a,b=""]=v.split(".");return BigInt(a)*factor+BigInt((b+"0".repeat(scale)).slice(0,scale)||"0");};
  return toInt(value)%toInt(step)===0n;
}
export function validateBybitTestnetInstrumentOrder(order:BybitTestnetLimitOrder,instrument:BybitTestnetInstrument):void{
  validateBybitTestnetLimitOrder(order);
  if(instrument.symbol!==order.symbol||instrument.status!=="Trading")throw new Error("Spot symbol is not currently tradable on testnet.");
  if(Number(order.quantity)<Number(instrument.minOrderQty)||Number(order.quantity)>Number(instrument.maxOrderQty))throw new Error("Order quantity is outside exchange limits.");
  if(!isMultipleOfStep(order.quantity,instrument.qtyStep)||!isMultipleOfStep(order.limitPrice,instrument.tickSize))throw new Error("Quantity or price does not match the exchange step/tick size.");
  const notional=Number(order.quantity)*Number(order.limitPrice);
  if(instrument.minOrderAmt&&notional<Number(instrument.minOrderAmt))throw new Error("Order value is below the exchange minimum.");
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
