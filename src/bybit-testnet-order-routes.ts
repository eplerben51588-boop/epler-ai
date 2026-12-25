import type { Env } from "./types";
import { requireSessionOwner } from "./auth";
import { decryptBybitTestnetCredentials } from "./bybit-testnet-vault";
import { submitBybitTestnetLimitOrder, getBybitTestnetBalances, getBybitTestnetInstrument, getBybitTestnetOrderStatus, cancelBybitTestnetOrder, validateBybitTestnetInstrumentOrder, type BybitTestnetCredentials } from "./bybit-testnet-orders";

type Row=Record<string,unknown>;
function out(data:unknown,status=200):Response{return new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"}})}
async function body(req:Request):Promise<Row|null>{
 const n=Number(req.headers.get("content-length")||"0");if(n>2048||!req.body)return null;
 const reader=req.body.getReader(),chunks:Uint8Array[]=[];let size=0;
 try{while(true){const x=await reader.read();if(x.done)break;size+=x.value.byteLength;if(size>2048){await reader.cancel();return null}chunks.push(x.value)}}finally{reader.releaseLock()}
 const bytes=new Uint8Array(size);let i=0;for(const c of chunks){bytes.set(c,i);i+=c.length}
 try{const v:unknown=JSON.parse(new TextDecoder("utf-8",{fatal:true,ignoreBOM:true}).decode(bytes));return v&&typeof v==="object"&&!Array.isArray(v)?v as Row:null}catch{return null}
}
function dec(v:unknown):v is string{return typeof v==="string"&&/^(?:0|[1-9]\d{0,11})(?:\.\d{1,12})?$/.test(v)&&Number.isFinite(Number(v))&&Number(v)>0}
export async function handleBybitTestnetOrderRoutes(req:Request,env:Env,url:URL):Promise<Response>{
 if(!env.MEDIA_DB)return out({error:"Testnet order storage is not configured."},503);
 const origin=req.headers.get("origin");
 if(url.protocol!=="https:"||(req.method!=="GET"&&origin!==url.origin)||(origin!==null&&origin!==url.origin))return out({error:"Same-origin HTTPS request required."},403);
 const session=await requireSessionOwner(req,env);if(session instanceof Response)return out({error:"Sign in first."},session.status);
 const owner=session.ownerId,base="/api/bybit-testnet/orders";
 const credentialForRead=async(id:string)=>env.MEDIA_DB!.prepare("SELECT encrypted_credentials FROM bybit_testnet_credentials WHERE credential_id=? AND owner_id=? AND status='confirmed'").bind(id,owner).first<{encrypted_credentials:string}>();
 if(url.pathname==="/api/bybit-testnet/balances"&&req.method==="GET"){
  const id=url.searchParams.get("credentialId")||"";if(!/^[0-9a-f-]{36}$/i.test(id))return out({error:"Select a confirmed testnet account."},400);
  const row=await credentialForRead(id);if(!row)return out({error:"Confirmed testnet credential not found."},404);
  try{const credentials=await decryptBybitTestnetCredentials(env,row.encrypted_credentials),balances=await getBybitTestnetBalances(credentials);return out({environment:"Bybit TESTNET",balances:balances.map(b=>({coin:b.coin,walletBalance:b.walletBalance,locked:b.locked,available:(Number(b.walletBalance)-Number(b.locked)).toString()})),liveTrading:false})}
  catch(e){return out({error:e instanceof Error?e.message:"Balance read failed."},502)}
 }
 if(url.pathname==="/api/bybit-testnet/instrument"&&req.method==="GET"){
  const symbol=(url.searchParams.get("symbol")||"").toUpperCase();if(!/^[A-Z0-9]{5,24}$/.test(symbol))return out({error:"Provide a valid Spot symbol."},400);
  try{const rules=await getBybitTestnetInstrument(symbol);return out({environment:"Bybit TESTNET",instrument:rules})}
  catch(e){return out({error:e instanceof Error?e.message:"Instrument lookup failed."},502)}
 }
 if(url.pathname===base&&req.method==="GET"){
  const rows=await env.MEDIA_DB.prepare("SELECT intent_id,symbol,side,quantity,limit_price,quote_value,order_link_id,status,provider_order_id,provider_status,created_at,updated_at FROM bybit_testnet_order_intents WHERE owner_id=? ORDER BY created_at DESC LIMIT 30").bind(owner).all();
  return out({environment:"testnet",orders:rows.results||[],liveTrading:false});
 }
 if(url.pathname===base&&req.method==="POST"){
  const v=await body(req);if(!v)return out({error:"Provide a valid JSON order."},400);
  const credentialId=typeof v.credentialId==="string"?v.credentialId:"",symbol=typeof v.symbol==="string"?v.symbol.toUpperCase():"",side=v.side,quantity=v.quantity,limitPrice=v.limitPrice;
  if(!/^[0-9a-f-]{36}$/i.test(credentialId)||!/^[A-Z0-9]{5,24}$/.test(symbol)||(side!=="Buy"&&side!=="Sell")||!dec(quantity)||!dec(limitPrice))return out({error:"Provide a valid testnet credential, Spot symbol, side, quantity and limit price."},400);
  const q=Number(quantity)*Number(limitPrice);if(!Number.isFinite(q)||q<=0||q>1000)return out({error:"Testnet order quote value must be at most 1,000 USDT-equivalent."},400);
  const cred=await env.MEDIA_DB.prepare("SELECT credential_id FROM bybit_testnet_credentials WHERE credential_id=? AND owner_id=? AND status='confirmed'").bind(credentialId,owner).first();
  if(!cred)return out({error:"A confirmed Bybit testnet credential is required."},409);
  const id=crypto.randomUUID(),link="epler"+crypto.randomUUID().replace(/-/g,"").slice(0,28),now=new Date().toISOString();
  await env.MEDIA_DB.prepare("INSERT INTO bybit_testnet_order_intents (intent_id,owner_id,credential_id,symbol,side,quantity,limit_price,quote_value,order_link_id,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,'pending_confirmation',?,?)")
   .bind(id,owner,credentialId,symbol,side,quantity,limitPrice,q,link,now,now).run();
  return out({intent:{intentId:id,environment:"Bybit TESTNET",symbol,side,quantity,limitPrice,estimatedQuoteValue:q,orderType:"Spot Limit",timeInForce:"GTC",orderLinkId:link,status:"pending_confirmation",expiresInSeconds:600},note:"No order has been submitted. Review this exact order and confirm separately."},201);
 }
 const cancelExchangeMatch=url.pathname.match(/^\/api\/bybit-testnet\/orders\/([0-9a-f-]{36})\/cancel-exchange$/i);
 if(cancelExchangeMatch&&req.method==="POST"){
  const v=await body(req);if(!v||v.confirm!=="CANCEL_TESTNET_ORDER")return out({error:"Explicit testnet cancellation confirmation is required."},400);
  const row=await env.MEDIA_DB.prepare("SELECT i.symbol,i.order_link_id,i.status,i.provider_order_id,c.encrypted_credentials,c.status AS credential_status FROM bybit_testnet_order_intents i JOIN bybit_testnet_credentials c ON c.credential_id=i.credential_id AND c.owner_id=i.owner_id WHERE i.intent_id=? AND i.owner_id=?").bind(cancelExchangeMatch[1],owner).first<Row>();
  if(!row)return out({error:"Testnet order not found."},404);
  if(row.credential_status!=="confirmed")return out({error:"The testnet credential is not active."},409);
  if(!row.provider_order_id&&row.status!=="outcome_unknown")return out({error:"No provider order identity is recorded. Reconcile status first."},409);
  try{
   const credentials=await decryptBybitTestnetCredentials(env,String(row.encrypted_credentials));
   const state=await getBybitTestnetOrderStatus(credentials,String(row.order_link_id));
   if(state.orderStatus!=="New"&&state.orderStatus!=="PartiallyFilled")return out({error:"This order is not cancellable. Current exchange status: "+state.orderStatus,orderStatus:state.orderStatus},409);
   const cancelled=await cancelBybitTestnetOrder(credentials,String(row.symbol),String(row.order_link_id));
   await env.MEDIA_DB.prepare("UPDATE bybit_testnet_order_intents SET provider_order_id=?,provider_status=?,updated_at=? WHERE intent_id=? AND owner_id=?").bind(cancelled.orderId,"CancelRequested",new Date().toISOString(),cancelExchangeMatch[1],owner).run();
   return out({environment:"Bybit TESTNET",intentId:cancelExchangeMatch[1],...cancelled,note:"Cancellation requested. Refresh exchange status to verify it completed; any partial fill remains executed."});
  }catch(e){return out({error:e instanceof Error?e.message:"Testnet cancellation could not be verified.",note:"Refresh order status before attempting another cancellation."},502)}
 }
 const statusMatch=url.pathname.match(/^\/api\/bybit-testnet\/orders\/([0-9a-f-]{36})\/status$/i);
 if(statusMatch&&req.method==="GET"){
  const row=await env.MEDIA_DB.prepare("SELECT i.order_link_id,i.provider_order_id,i.status,c.encrypted_credentials,c.status AS credential_status FROM bybit_testnet_order_intents i JOIN bybit_testnet_credentials c ON c.credential_id=i.credential_id AND c.owner_id=i.owner_id WHERE i.intent_id=? AND i.owner_id=?").bind(statusMatch[1],owner).first<Row>();
  if(!row)return out({error:"Testnet order not found."},404);
  if(row.credential_status!=="confirmed")return out({status:row.status,providerStatus:null,note:"Testnet credential is not active."});
  try{const credentials=await decryptBybitTestnetCredentials(env,String(row.encrypted_credentials));const state=await getBybitTestnetOrderStatus(credentials,String(row.order_link_id));await env.MEDIA_DB.prepare("UPDATE bybit_testnet_order_intents SET provider_order_id=?,provider_status=?,status=CASE WHEN status='outcome_unknown' THEN 'accepted' ELSE status END,updated_at=? WHERE intent_id=? AND owner_id=?").bind(state.orderId,state.orderStatus,new Date().toISOString(),statusMatch[1],owner).run();return out({environment:"Bybit TESTNET",intentId:statusMatch[1],...state})}
  catch(e){return out({error:e instanceof Error?e.message:"Order status unavailable."},502)}
 }
 const match=url.pathname.match(/^\/api\/bybit-testnet\/orders\/([0-9a-f-]{36})\/(confirm|cancel)$/i);
 if(!match||req.method!=="POST")return out({error:"Testnet order route not found."},404);
 const [,id,action]=match,now=new Date().toISOString();
 if(action==="cancel"){
  const pending=await env.MEDIA_DB.prepare("SELECT created_at FROM bybit_testnet_order_intents WHERE intent_id=? AND owner_id=? AND status='pending_confirmation'").bind(id,owner).first<{created_at:string}>();
  if(!pending)return out({error:"Order is not pending or was not found."},409);
  const age=Date.now()-Date.parse(pending.created_at);if(!Number.isFinite(age)||age<0||age>10*60*1000)return out({error:"Order preview expired. It cannot be confirmed or cancelled."},409);
  const r=await env.MEDIA_DB.prepare("UPDATE bybit_testnet_order_intents SET status='cancelled',updated_at=? WHERE intent_id=? AND owner_id=? AND status='pending_confirmation'").bind(now,id,owner).run();
  return r.meta.changes?out({cancelled:true,intentId:id}):out({error:"Order changed before cancellation."},409);
 }
 const row=await env.MEDIA_DB.prepare("SELECT i.*,c.encrypted_credentials,c.status AS credential_status FROM bybit_testnet_order_intents i JOIN bybit_testnet_credentials c ON c.credential_id=i.credential_id AND c.owner_id=i.owner_id WHERE i.intent_id=? AND i.owner_id=?").bind(id,owner).first<Row>();
 if(!row)return out({error:"Testnet order intent not found."},404);
 if(row.status!=="pending_confirmation"||row.credential_status!=="confirmed")return out({error:"Order is no longer pending or the testnet key is not confirmed."},409);
 const age=Date.now()-Date.parse(String(row.created_at));if(!Number.isFinite(age)||age<0||age>10*60*1000)return out({error:"Order confirmation expired. Create a new review."},409);
 const claim=await env.MEDIA_DB.prepare("UPDATE bybit_testnet_order_intents SET status='submitting',updated_at=? WHERE intent_id=? AND owner_id=? AND status='pending_confirmation'").bind(now,id,owner).run();
 if(!claim.meta.changes)return out({error:"This order was already confirmed or changed. Duplicate submission blocked."},409);
 let credentials:BybitTestnetCredentials;
 const order={symbol:String(row.symbol),side:row.side as "Buy"|"Sell",quantity:String(row.quantity),limitPrice:String(row.limit_price),orderLinkId:String(row.order_link_id)};
 try{
  credentials=await decryptBybitTestnetCredentials(env,String(row.encrypted_credentials));
  const instrument=await getBybitTestnetInstrument(order.symbol);
  validateBybitTestnetInstrumentOrder(order,instrument);
  const balances=await getBybitTestnetBalances(credentials);
  const neededCoin=order.side==="Buy"?instrument.quoteCoin:instrument.baseCoin;
  const needed=order.side==="Buy"?Number(row.quote_value):Number(order.quantity);
  const balance=balances.find(b=>b.coin===neededCoin),available=balance?Number(balance.walletBalance)-Number(balance.locked):0;
  if(!Number.isFinite(available)||available+1e-12<needed)throw new Error("Insufficient available "+neededCoin+" balance on Bybit testnet. Order was not submitted.");
 }catch(e){
  await env.MEDIA_DB.prepare("UPDATE bybit_testnet_order_intents SET status='rejected',updated_at=? WHERE intent_id=? AND owner_id=? AND status='submitting'").bind(new Date().toISOString(),id,owner).run();
  return out({submitted:false,intentId:id,status:"rejected",error:e instanceof Error?e.message:"Testnet preflight failed. Order was not submitted.",note:"No order-create request was sent to Bybit."},422);
 }
 try{
  const result=await submitBybitTestnetLimitOrder(credentials,order);
  await env.MEDIA_DB.prepare("UPDATE bybit_testnet_order_intents SET status='accepted',provider_order_id=?,provider_status=?,updated_at=? WHERE intent_id=? AND owner_id=? AND status='submitting'").bind(result.orderId,result.status,new Date().toISOString(),id,owner).run();
  return out({submitted:true,environment:"Bybit TESTNET",intentId:id,orderId:result.orderId,orderLinkId:result.orderLinkId,status:result.status,liveTrading:false});
 }catch(e){
  await env.MEDIA_DB.prepare("UPDATE bybit_testnet_order_intents SET status='outcome_unknown',updated_at=? WHERE intent_id=? AND owner_id=? AND status='submitting'").bind(new Date().toISOString(),id,owner).run();
  return out({submitted:false,intentId:id,status:"outcome_unknown",error:e instanceof Error?e.message:"Testnet submission outcome could not be verified.",note:"Do not retry automatically. Check the Bybit testnet order history using the order link ID."},502);
 }
}
