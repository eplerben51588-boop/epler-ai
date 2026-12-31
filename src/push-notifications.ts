import type { Env } from "./types";
import { requireSessionOwner } from "./auth";

const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"}});
type DeliveryRow={alert_id:string;device_token:string;owner_id:string;market:string;symbol:string;direction:string;score:number;reference_price:number;created_at:string;attempts:number};
type GoogleToken={access_token:string;expires_in:number;token_type:string};
export const PUSH_DELIVERY_SELECT_SQL = "SELECT d.alert_id,d.device_token,a.owner_id,d.status,d.attempts,a.market,a.symbol,a.direction,a.score,a.reference_price,a.created_at FROM market_alert_push_deliveries d JOIN market_alert_events a ON a.alert_id=d.alert_id JOIN market_alert_push_devices p ON p.device_token=d.device_token AND p.owner_id=a.owner_id WHERE d.status='pending' AND d.next_attempt_at<=? AND a.created_at>=? ORDER BY d.next_attempt_at LIMIT 30";
export const PUSH_DELIVERY_PRUNE_SQL = "DELETE FROM market_alert_push_deliveries WHERE status='pending' AND NOT EXISTS (SELECT 1 FROM market_alert_events a JOIN market_alert_push_devices p ON p.device_token=market_alert_push_deliveries.device_token AND p.owner_id=a.owner_id WHERE a.alert_id=market_alert_push_deliveries.alert_id)";
export const DELETE_INVALID_TOKEN_SQL = "DELETE FROM market_alert_push_devices WHERE device_token=? AND owner_id=?";
export function buildMarketAlertPushData(row: Pick<DeliveryRow, "alert_id" | "market" | "symbol" | "direction" | "score">): Record<string,string> {
 return {
  type: "market_opportunity",
  title: "EPLER AI · " + (row.direction === "buy_watch" ? "BUY WATCH" : "SELL WATCH"),
  body: row.symbol + " · " + row.score + "/100 setup score · Review the evidence and risk. No trade was placed.",
  alertId: row.alert_id,
  symbol: row.symbol,
  direction: row.direction,
  score: String(row.score),
  market: row.market
 };
}
function isExactTokenRequestBody(body:Record<string,unknown>):boolean {
 const keys=Object.keys(body);
 return keys.length===1 && keys[0]==="token" &&
  Object.getOwnPropertyDescriptor(body,"token")?.enumerable===true &&
  Object.prototype.hasOwnProperty.call(body,"token");
}
export function isValidFirebaseRegistrationToken(value:string):boolean{return value.length>=20&&value.length<=4096&&!/[\s\u0000-\u001f\u007f]/.test(value)}
async function readPushRequestBody(request:Request):Promise<{ok:true;body:Record<string,unknown>}|{ok:false;status:400|413}>{
 const declared=request.headers.get("content-length");
 if(declared!==null&&/^\d+$/.test(declared)&&Number(declared)>8192)return{ok:false,status:413};
 let raw:string;
 try{raw=await request.text()}catch{return{ok:false,status:400}}
 if(new TextEncoder().encode(raw).byteLength>8192)return{ok:false,status:413};
 let parsed:unknown;
 try{parsed=JSON.parse(raw)}catch{return{ok:false,status:400}}
 if(!parsed||typeof parsed!=="object"||Array.isArray(parsed))return{ok:false,status:400};
 const prototype=Object.getPrototypeOf(parsed);
 if(prototype!==Object.prototype&&prototype!==null)return{ok:false,status:400};
 return{ok:true,body:parsed as Record<string,unknown>};
}
export function isUnregisteredFirebaseToken(status:number,responseBody:string):boolean{
 if(status!==400&&status!==404)return false;
 try{
  const payload=JSON.parse(responseBody) as {error?:{status?:unknown;details?:Array<{errorCode?:unknown}>}};
  return payload.error?.status==="UNREGISTERED"||!!payload.error?.details?.some(detail=>detail.errorCode==="UNREGISTERED");
 }catch{return false}
}
function b64url(bytes:Uint8Array):string{return btoa(String.fromCharCode(...bytes)).replace(/=/g,"").replace(/\+/g,"-").replace(/\//g,"_");}
function utf8(value:string):Uint8Array{return new TextEncoder().encode(value);}
function pemBytes(pem:string):Uint8Array{
 const body=pem.replace(/\\n/g,"\n").replace(/-----BEGIN PRIVATE KEY-----/g,"").replace(/-----END PRIVATE KEY-----/g,"").replace(/\s/g,"");
 const binary=atob(body);return Uint8Array.from(binary,c=>c.charCodeAt(0));
}
async function googleAccessToken(env:Env):Promise<string>{
 if(!env.FCM_PROJECT_ID||!env.FCM_CLIENT_EMAIL||!env.FCM_PRIVATE_KEY)throw new Error("FCM sender credentials are not configured.");
 const now=Math.floor(Date.now()/1000);
 const header=b64url(utf8(JSON.stringify({alg:"RS256",typ:"JWT"})));
 const claims=b64url(utf8(JSON.stringify({iss:env.FCM_CLIENT_EMAIL,scope:"https://www.googleapis.com/auth/firebase.messaging",aud:"https://oauth2.googleapis.com/token",iat:now,exp:now+3600})));
 const unsigned=header+"."+claims;
 const key=await crypto.subtle.importKey("pkcs8",pemBytes(env.FCM_PRIVATE_KEY),{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["sign"]);
 const signature=new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5",key,utf8(unsigned)));
 const assertion=unsigned+"."+b64url(signature);
 const response=await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},body:new URLSearchParams({grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer",assertion})});
 if(!response.ok)throw new Error("Google OAuth token exchange failed.");
 const data=await response.json() as GoogleToken;
 if(!data.access_token)throw new Error("Google OAuth did not return an access token.");
 return data.access_token;
}
export async function queueMarketAlertPush(env:Env,alertId:string,ownerId:string):Promise<void>{
 if(!env.MEDIA_DB)return;
 await env.MEDIA_DB.prepare("INSERT OR IGNORE INTO market_alert_push_deliveries(alert_id,device_token,status,attempts,next_attempt_at) SELECT ?,device_token,'pending',0,? FROM market_alert_push_devices WHERE owner_id=?")
  .bind(alertId,new Date().toISOString(),ownerId).run();
}
export async function handlePushNotificationRoutes(request:Request,env:Env,url:URL):Promise<Response>{
 if(url.pathname!=="/api/market-alerts/push-token")return json({error:"Push route not found."},404);
 if(!env.MEDIA_DB)return json({error:"Push registration storage is not configured."},503);
 const origin=new URL(request.url);
 if(origin.protocol!=="https:"||request.headers.get("origin")!==origin.origin)return json({error:"Same-origin HTTPS request required."},403);
 const session=await requireSessionOwner(request,env);if(session instanceof Response)return session;
 if(request.method==="POST"){
  const parsed=await readPushRequestBody(request);
  if(!parsed.ok)return json({error:parsed.status===413?"Request too large.":"Request body must be a JSON object."},parsed.status);
  if(!isExactTokenRequestBody(parsed.body))return json({error:"Only the device token field is accepted."},400);
  const token=typeof parsed.body.token==="string"?parsed.body.token.trim():"";
  if(!isValidFirebaseRegistrationToken(token))return json({error:"Invalid Firebase device token."},400);
  const now=new Date().toISOString();
  // A device token is globally unique. If a device signs into a different owner,
  // discard the previous owner's queued deliveries before transferring ownership.
  // D1 batch keeps cleanup and reassignment in one atomic transaction.
  await env.MEDIA_DB.batch([
   env.MEDIA_DB.prepare("DELETE FROM market_alert_push_deliveries WHERE device_token=? AND alert_id IN (SELECT alert_id FROM market_alert_events WHERE owner_id<>?)")
    .bind(token,session.ownerId),
   env.MEDIA_DB.prepare("INSERT INTO market_alert_push_devices(device_token,owner_id,platform,created_at,updated_at) VALUES(?,?,'android',?,?) ON CONFLICT(device_token) DO UPDATE SET owner_id=excluded.owner_id,platform='android',updated_at=excluded.updated_at")
    .bind(token,session.ownerId,now,now)
  ]);
  return json({registered:true,platform:"android",deliveryConfigured:!!(env.FCM_PROJECT_ID&&env.FCM_CLIENT_EMAIL&&env.FCM_PRIVATE_KEY),note:"This device is registered. Push delivery becomes active after server-side Firebase credentials are configured."},201);
 }
 if(request.method==="DELETE"){
  const parsed=await readPushRequestBody(request);
  if(!parsed.ok)return json({error:parsed.status===413?"Request too large.":"Request body must be a JSON object."},parsed.status);
  if(!isExactTokenRequestBody(parsed.body))return json({error:"Only the device token field is accepted."},400);
  const token=typeof parsed.body.token==="string"?parsed.body.token.trim():"";
  if(!token||token.length>4096)return json({error:"Provide the registered device token."},400);
  const result=await env.MEDIA_DB.prepare(DELETE_INVALID_TOKEN_SQL).bind(token,session.ownerId).run();
  return json({unregistered:result.meta.changes>0});
 }
 return json({error:"Method not allowed."},405);
}
export async function processMarketAlertPushDeliveries(env:Env,now=new Date()):Promise<{sent:number;failed:number;pending:number}>{
 if(!env.MEDIA_DB)return{sent:0,failed:0,pending:0};
 const expiredBefore=new Date(now.getTime()-24*60*60_000).toISOString();
 // Run outbox maintenance even without FCM credentials so expired rows do not remain pending forever.
 await env.MEDIA_DB.prepare(PUSH_DELIVERY_PRUNE_SQL).run();
 await env.MEDIA_DB.prepare("UPDATE market_alert_push_deliveries SET status='failed',last_error='Alert expired before push delivery' WHERE status='pending' AND alert_id IN (SELECT alert_id FROM market_alert_events WHERE created_at<?)")
  .bind(expiredBefore).run();
 if(!env.FCM_PROJECT_ID||!env.FCM_CLIENT_EMAIL||!env.FCM_PRIVATE_KEY)return{sent:0,failed:0,pending:0};
 const due=await env.MEDIA_DB.prepare(PUSH_DELIVERY_SELECT_SQL)
  .bind(now.toISOString(),expiredBefore).all<DeliveryRow>();
 let sent=0,failed=0,pending=0,accessToken:string;
 try{accessToken=await googleAccessToken(env)}catch{return{sent:0,failed:0,pending:(due.results||[]).length}}
 for(const row of due.results||[]){
  try{
   const response=await fetch("https://fcm.googleapis.com/v1/projects/"+encodeURIComponent(env.FCM_PROJECT_ID)+"/messages:send",{
    method:"POST",headers:{authorization:"Bearer "+accessToken,"content-type":"application/json"},
    body:JSON.stringify({message:{token:row.device_token,data:buildMarketAlertPushData(row),android:{priority:"HIGH",ttl:"86400s"}}})
   });
   if(response.ok){
    await env.MEDIA_DB.prepare("UPDATE market_alert_push_deliveries SET status='sent',sent_at=?,attempts=attempts+1,last_error=NULL WHERE alert_id=? AND device_token=? AND status='pending'")
     .bind(now.toISOString(),row.alert_id,row.device_token).run();sent++;continue;
   }
   const failure=await response.text();
   const invalid=isUnregisteredFirebaseToken(response.status,failure);
   if(invalid){
    await env.MEDIA_DB.prepare("DELETE FROM market_alert_push_devices WHERE device_token=? AND owner_id=?").bind(row.device_token,row.owner_id).run();failed++;continue;
   }
   const attempts=row.attempts+1,terminal=attempts>=6;
   const retryAt=new Date(now.getTime()+Math.min(6*60*60_000,30_000*2**attempts)).toISOString();
   await env.MEDIA_DB.prepare("UPDATE market_alert_push_deliveries SET status=?,attempts=?,next_attempt_at=?,last_error=? WHERE alert_id=? AND device_token=? AND status='pending'")
    .bind(terminal?"failed":"pending",attempts,retryAt,"FCM HTTP "+response.status,row.alert_id,row.device_token).run();
   if(terminal)failed++;else pending++;
  }catch{
   const attempts=row.attempts+1,terminal=attempts>=6;
   await env.MEDIA_DB.prepare("UPDATE market_alert_push_deliveries SET status=?,attempts=?,next_attempt_at=?,last_error=? WHERE alert_id=? AND device_token=? AND status='pending'")
    .bind(terminal?"failed":"pending",attempts,new Date(now.getTime()+Math.min(6*60*60_000,30_000*2**attempts)).toISOString(),"FCM request failed",row.alert_id,row.device_token).run();
   if(terminal)failed++;else pending++;
  }
 }
 return{sent,failed,pending};
}
