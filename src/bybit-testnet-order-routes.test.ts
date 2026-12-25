import { beforeEach, describe, expect, it, vi } from "vitest";
import { handleBybitTestnetOrderRoutes } from "./bybit-testnet-order-routes";
import { requireSessionOwner } from "./auth";
import { decryptBybitTestnetCredentials } from "./bybit-testnet-vault";
import { getBybitTestnetBalances, getBybitTestnetInstrument, submitBybitTestnetLimitOrder, validateBybitTestnetInstrumentOrder, getBybitTestnetOrderStatus, cancelBybitTestnetOrder } from "./bybit-testnet-orders";

vi.mock("./auth",()=>({requireSessionOwner:vi.fn(async()=>({ownerId:"owner-1"}))}));
vi.mock("./bybit-testnet-vault",()=>({decryptBybitTestnetCredentials:vi.fn(async()=>({apiKey:"testnet-key-123",apiSecret:"testnet-secret-123456789"}))}));
vi.mock("./bybit-testnet-orders",()=>({
 getBybitTestnetBalances:vi.fn(async()=>[{coin:"USDT",walletBalance:"1000",locked:"0"}]),
 getBybitTestnetInstrument:vi.fn(async(symbol:string)=>({symbol,status:"Trading",baseCoin:"BTC",quoteCoin:"USDT",minOrderQty:"0.001",maxOrderQty:"10",qtyStep:"0.001",tickSize:"0.1",minOrderAmt:"5"})),
 validateBybitTestnetInstrumentOrder:vi.fn(),
 submitBybitTestnetLimitOrder:vi.fn(async(_credentials:unknown,order:{orderLinkId:string})=>({orderId:"provider-order-1",orderLinkId:order.orderLinkId,status:"accepted",testnet:true})),
 getBybitTestnetOrderStatus:vi.fn(async()=>({orderId:"provider-order-1",orderLinkId:"epler-test-link-123456",orderStatus:"New",cumExecQty:"0",avgPrice:"0"})),
 cancelBybitTestnetOrder:vi.fn(async(_credentials:unknown,_symbol:string,link:string)=>({orderId:"provider-order-1",orderLinkId:link,status:"cancel_requested" as const}))
}));

const intentId="11111111-1111-4111-8111-111111111111";
const credentialId="22222222-2222-4222-8222-222222222222";
const orderLinkId="epler-test-link-123456";
const intentRow={
 intent_id:intentId,owner_id:"owner-1",credential_id:credentialId,symbol:"BTCUSDT",side:"Buy",
 quantity:"0.001",limit_price:"50000",quote_value:50,order_link_id:orderLinkId,
 status:"accepted",provider_order_id:"provider-order-1",created_at:new Date().toISOString(),encrypted_credentials:"ciphertext",credential_status:"confirmed"
};
function env(balance="1000"){
 const db={prepare:(sql:string)=>({bind:(..._args:unknown[])=>({
  first:async()=>sql.includes("SELECT encrypted_credentials FROM bybit_testnet_credentials")?{encrypted_credentials:"ciphertext"}:
   sql.includes("SELECT credential_id FROM bybit_testnet_credentials")?{credential_id:credentialId}:
   sql.includes("SELECT i.*")?{...intentRow,status:"pending_confirmation"}:intentRow,
  run:async()=>({meta:{changes:1}}),
  all:async()=>({results:[]})
 })})};
 vi.mocked(getBybitTestnetBalances).mockResolvedValue([{coin:"USDT",walletBalance:balance,locked:"0"}]);
 return {MEDIA_DB:db} as never;
}
function request(path:string,method="GET",body?:unknown){
 return new Request("https://epler.test"+path,{method,headers:{"origin":"https://epler.test",...(body?{"content-type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{})});
}
describe("Bybit testnet order routes integration",()=>{
 beforeEach(()=>{vi.clearAllMocks();});
 it("returns owner-scoped testnet balances through the route",async()=>{
  const response=await handleBybitTestnetOrderRoutes(request("/api/bybit-testnet/balances?credentialId="+credentialId),env(),new URL("https://epler.test/api/bybit-testnet/balances?credentialId="+credentialId));
  expect(response.status).toBe(200);await expect(response.json()).resolves.toMatchObject({environment:"Bybit TESTNET",balances:[{coin:"USDT",available:"1000"}],liveTrading:false});
  expect(requireSessionOwner).toHaveBeenCalled();
 });
 it("checks instrument metadata through the authenticated route",async()=>{
  const url=new URL("https://epler.test/api/bybit-testnet/instrument?symbol=BTCUSDT");
  const response=await handleBybitTestnetOrderRoutes(request(url.pathname+url.search),env(),url);
  expect(response.status).toBe(200);await expect(response.json()).resolves.toMatchObject({instrument:{symbol:"BTCUSDT",qtyStep:"0.001"}});
 });
 it("submits only after exact stored intent preflight and balance verification",async()=>{
  const url=new URL("https://epler.test/api/bybit-testnet/orders/"+intentId+"/confirm");
  const response=await handleBybitTestnetOrderRoutes(request(url.pathname,"POST",{}),env(),url);
  expect(response.status).toBe(200);await expect(response.json()).resolves.toMatchObject({submitted:true,environment:"Bybit TESTNET",orderId:"provider-order-1"});
  expect(validateBybitTestnetInstrumentOrder).toHaveBeenCalled();
  expect(submitBybitTestnetLimitOrder).toHaveBeenCalledTimes(1);
 });
 it("blocks submission and records rejection when available balance is insufficient",async()=>{
  const url=new URL("https://epler.test/api/bybit-testnet/orders/"+intentId+"/confirm");
  const response=await handleBybitTestnetOrderRoutes(request(url.pathname,"POST",{}),env("10"),url);
  expect(response.status).toBe(422);await expect(response.json()).resolves.toMatchObject({submitted:false,status:"rejected"});
  expect(submitBybitTestnetLimitOrder).not.toHaveBeenCalled();
 });
});

describe("Bybit testnet cancellation route",()=>{
 it("requires explicit confirmation and requests cancellation for an open testnet order",async()=>{
  const url=new URL("https://epler.test/api/bybit-testnet/orders/"+intentId+"/cancel-exchange");
  const response=await handleBybitTestnetOrderRoutes(request(url.pathname,"POST",{confirm:"CANCEL_TESTNET_ORDER"}),env(),url);
  expect(response.status).toBe(200);
  await expect(response.json()).resolves.toMatchObject({environment:"Bybit TESTNET",status:"cancel_requested"});
  expect(getBybitTestnetOrderStatus).toHaveBeenCalled();
  expect(cancelBybitTestnetOrder).toHaveBeenCalledTimes(1);
 });
 it("does not request cancellation for an already-filled order",async()=>{
  vi.mocked(getBybitTestnetOrderStatus).mockResolvedValueOnce({orderId:"provider-order-1",orderLinkId,cumExecQty:"0.001",avgPrice:"50000",orderStatus:"Filled"});
  const url=new URL("https://epler.test/api/bybit-testnet/orders/"+intentId+"/cancel-exchange");
  const response=await handleBybitTestnetOrderRoutes(request(url.pathname,"POST",{confirm:"CANCEL_TESTNET_ORDER"}),env(),url);
  expect(response.status).toBe(409);
  expect(cancelBybitTestnetOrder).not.toHaveBeenCalled();
 });
});
