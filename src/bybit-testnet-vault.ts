import type { Env } from "./types";
import { requireSessionOwner } from "./auth";

type Obj = Record<string, unknown>;
export const BYBIT_TESTNET_API_ORIGIN = "https://api-testnet.bybit.com";
function reply(data: unknown, status=200): Response {
  return new Response(JSON.stringify(data), {status, headers: {"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff","referrer-policy":"no-referrer"}});
}
function enc(bytes: Uint8Array): string { let s=""; for(const b of bytes)s+=String.fromCharCode(b); return btoa(s).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,""); }
function dec(s:string):Uint8Array { const raw=atob(s.replace(/-/g,"+").replace(/_/g,"/").padEnd(Math.ceil(s.length/4)*4,"=")); return Uint8Array.from(raw,c=>c.charCodeAt(0)); }
export async function decryptBybitTestnetCredentials(env:Env,ciphertext:string):Promise<{apiKey:string;apiSecret:string}> {
  if(!env.OAUTH_TOKEN_ENCRYPTION_KEY) throw new Error("Encryption is not configured.");
  const raw=dec(env.OAUTH_TOKEN_ENCRYPTION_KEY);if(raw.length!==32)throw new Error("Encryption key must be 32 bytes.");
  const parts=ciphertext.split(".");if(parts.length!==2)throw new Error("Encrypted credential record is invalid.");
  const key=await crypto.subtle.importKey("raw",raw,{name:"AES-GCM"},false,["decrypt"]);
  const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:dec(parts[0])},key,dec(parts[1]));
  const value=JSON.parse(new TextDecoder("utf-8",{fatal:true,ignoreBOM:true}).decode(plain)) as Obj;
  if(typeof value.apiKey!=="string"||typeof value.apiSecret!=="string")throw new Error("Encrypted credential payload is invalid.");
  return {apiKey:value.apiKey,apiSecret:value.apiSecret};
}
async function encrypt(env:Env, value:unknown):Promise<string> {
  if(!env.OAUTH_TOKEN_ENCRYPTION_KEY) throw new Error("Encryption is not configured.");
  const raw=dec(env.OAUTH_TOKEN_ENCRYPTION_KEY); if(raw.length!==32) throw new Error("Encryption key must be 32 bytes.");
  const key=await crypto.subtle.importKey("raw",raw,{name:"AES-GCM"},false,["encrypt"]);
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv},key,new TextEncoder().encode(JSON.stringify(value)));
  return enc(iv)+"."+enc(new Uint8Array(cipher));
}
async function hmac(secret:string, message:string):Promise<string> {
  const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  return Array.from(new Uint8Array(await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(message))),b=>b.toString(16).padStart(2,"0")).join("");
}
async function parseBody(request:Request):Promise<Obj|null> {
  const length=Number(request.headers.get("content-length")||"0"); if(length>4096||!request.body)return null;
  const reader=request.body.getReader();let size=0;const chunks:Uint8Array[]=[];
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>4096){await reader.cancel();return null;}chunks.push(value);}}finally{reader.releaseLock();}
  const bytes=new Uint8Array(size);let at=0;for(const c of chunks){bytes.set(c,at);at+=c.length;}
  try{const x:unknown=JSON.parse(new TextDecoder("utf-8",{fatal:true,ignoreBOM:true}).decode(bytes));return x&&typeof x==="object"&&!Array.isArray(x)?x as Obj:null;}catch{return null;}
}
async function verifyTestnetKey(apiKey:string,apiSecret:string):Promise<string> {
  const ts=String(Date.now()), window="5000", signature=await hmac(apiSecret,ts+apiKey+window);
  const response=await fetch(BYBIT_TESTNET_API_ORIGIN+"/v5/user/query-api",{method:"GET",headers:{"X-BAPI-API-KEY":apiKey,"X-BAPI-TIMESTAMP":ts,"X-BAPI-RECV-WINDOW":window,"X-BAPI-SIGN":signature,accept:"application/json"},redirect:"error",signal:AbortSignal.timeout(10000)});
  const text=await response.text();if(text.length>32768||!response.ok)throw new Error("Bybit testnet key verification failed.");
  const data=JSON.parse(text) as Obj;const result=data.result as Obj|undefined;
  if(data.retCode!==0||!result||result.apiKey!==apiKey||result.readOnly!==0||
    (typeof result.userID!=="string"&&typeof result.userID!=="number")||
    !result.permissions||typeof result.permissions!=="object"||Array.isArray(result.permissions)) throw new Error("Could not verify a writable Bybit testnet key.");
  const permissions=result.permissions as Obj;
  if(!Array.isArray(permissions.Spot)||JSON.stringify(permissions.Spot)!==JSON.stringify(["SpotTrade"])) throw new Error("Testnet key must have SpotTrade permission only.");
  const denied=["Wallet","ContractTrade","Options","Derivatives","Exchange","Earn","FiatP2P","FiatBitPay","FiatConvertBroker","BitCard","ByXPost","Affiliate","BlockTrade","NFT","CopyTrading","Compliance","FiatGlobalPay"];
  for(const name of denied) if(!Array.isArray(permissions[name])||(permissions[name] as unknown[]).length!==0) throw new Error("Testnet key has extra or unverifiable permissions: "+name+".");
  return String(result.userID);
}
export async function handleBybitTestnetVault(request:Request,env:Env,url:URL):Promise<Response>{
  if(!url.pathname.startsWith("/api/bybit-testnet"))return reply({error:"Not found."},404);
  if(!env.MEDIA_DB)return reply({error:"Testnet vault storage is not configured."},503);
  const origin=request.headers.get("origin");
  if(url.protocol!=="https:"||(request.method!=="GET"&&origin!==url.origin)||(origin!==null&&origin!==url.origin))return reply({error:"Same-origin HTTPS request required."},403);
  const session=await requireSessionOwner(request,env);if(session instanceof Response)return reply({error:"Sign in first."},session.status);
  const owner=session.ownerId;
  if(url.pathname==="/api/bybit-testnet/credentials"&&request.method==="GET"){
    const rows=await env.MEDIA_DB.prepare("SELECT credential_id,account_uid,status,approved_at,created_at,updated_at FROM bybit_testnet_credentials WHERE owner_id=? ORDER BY created_at DESC LIMIT 20").bind(owner).all();
    return reply({credentials:(rows.results||[]).map((r:Obj)=>({...r,environment:"testnet",liveTrading:false,withdrawals:false,transfers:false}))});
  }
  if(url.pathname==="/api/bybit-testnet/credentials"&&request.method==="POST"){
    if(!env.OAUTH_TOKEN_ENCRYPTION_KEY)return reply({error:"Encrypted testnet vault is not configured."},503);
    const input=await parseBody(request);if(!input)return reply({error:"A valid JSON body up to 4 KB is required."},400);
    const apiKey=typeof input.apiKey==="string"?input.apiKey.trim():"",apiSecret=typeof input.apiSecret==="string"?input.apiSecret.trim():"";
    if(apiKey.length<8||apiKey.length>256||apiSecret.length<16||apiSecret.length>512||/[\r\n]/.test(apiKey+apiSecret))return reply({error:"Provide valid testnet credentials."},400);
    try{
      const uid=await verifyTestnetKey(apiKey,apiSecret),cipher=await encrypt(env,{apiKey,apiSecret}),now=new Date().toISOString(),id=crypto.randomUUID();
      const old=await env.MEDIA_DB.prepare("SELECT credential_id,status FROM bybit_testnet_credentials WHERE owner_id=? AND account_uid=?").bind(owner,uid).first<{credential_id:string;status:string}>();
      if(old?.status==="confirmed")return reply({error:"A confirmed testnet key already exists for this UID. Revoke it before replacing."},409);
      if(old)await env.MEDIA_DB.prepare("UPDATE bybit_testnet_credentials SET encrypted_credentials=?,status='pending_confirmation',approved_at=NULL,updated_at=? WHERE credential_id=? AND owner_id=?").bind(cipher,now,old.credential_id,owner).run();
      else await env.MEDIA_DB.prepare("INSERT INTO bybit_testnet_credentials (credential_id,owner_id,account_uid,encrypted_credentials,status,created_at,updated_at) VALUES (?,?,?,?,'pending_confirmation',?,?)").bind(id,owner,uid,cipher,now,now).run();
      return reply({credentialId:old?.credential_id||id,accountUid:uid,status:"pending_confirmation",environment:"testnet",liveTrading:false,note:"Verified testnet-only SpotTrade key encrypted. Review and confirm below. Confirmation does not submit an order."},201);
    }catch(e){return reply({error:e instanceof Error?e.message:"Testnet key verification failed."},422);}
  }
  const match=url.pathname.match(/^\/api\/bybit-testnet\/credentials\/([0-9a-f-]{36})\/(confirm|revoke)$/i);
  if(!match||request.method!=="POST")return reply({error:"Testnet vault route not found."},404);
  const [,id,action]=match,now=new Date().toISOString();
  const row=await env.MEDIA_DB.prepare("SELECT status FROM bybit_testnet_credentials WHERE credential_id=? AND owner_id=?").bind(id,owner).first<{status:string}>();
  if(!row)return reply({error:"Testnet credential not found."},404);
  if(action==="confirm"){
    if(row.status!=="pending_confirmation")return reply({error:"Only a pending testnet key can be confirmed."},409);
    const changed=await env.MEDIA_DB.prepare("UPDATE bybit_testnet_credentials SET status='confirmed',approved_at=?,updated_at=? WHERE credential_id=? AND owner_id=? AND status='pending_confirmation'").bind(now,now,id,owner).run();
    if(!changed.meta.changes)return reply({error:"Credential changed. Refresh and review again."},409);
    return reply({confirmed:true,credentialId:id,environment:"testnet",orderSubmissionEnabled:false,liveTrading:false});
  }
  if(row.status==="revoked")return reply({error:"Credential already revoked."},409);
  await env.MEDIA_DB.prepare("UPDATE bybit_testnet_credentials SET status='revoked',encrypted_credentials='',updated_at=? WHERE credential_id=? AND owner_id=?").bind(now,id,owner).run();
  return reply({revoked:true,credentialId:id,credentialsErased:true,liveTrading:false});
}
