import { describe, expect, it } from "vitest";
import worker from "./index";
import type { Env } from "./types";

const owners = new Map<string,string>();
async function hash(token:string) {
 const bytes=new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token)));
 let raw=""; for(const b of bytes) raw+=String.fromCharCode(b);
 return btoa(raw).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"");
}
function mockDb(rows:Array<Record<string,unknown>>) {
 const calls:Array<{sql:string;values:unknown[]}>= [];
 const db={
  prepare(sql:string){return {bind(...values:unknown[]){return {
   first:async()=>{calls.push({sql,values});
    if(sql.includes("FROM auth_sessions s JOIN auth_users")) return {owner_id:owners.get(String(values[0]))||null};
    if(sql.includes("FROM app_permissions")&&sql.includes("permission_id = ? AND owner_id = ?"))
     return rows.find(r=>r.permission_id===values[0]&&r.owner_id===values[1])||null;
    return null;
   },
   all:async()=>{calls.push({sql,values});
    if(sql.includes("SELECT permission_id FROM app_permissions")) return {results:[]};
    if(sql.includes("SELECT permission_id, provider, account_id")) return {results:rows.filter(r=>r.owner_id===values[0])};
    return {results:[]};
   },
   run:async()=>{calls.push({sql,values});return {success:true,meta:{changes:1}};}
  };}},
  batch:async(items:unknown[])=>{calls.push({sql:"BATCH",values:items});return [];}
 } as unknown as D1Database;
 return {db,calls};
}
function req(path:string,token?:string,method="GET") {
 return new Request("https://epler.example"+path,{method,headers:{
  origin:"https://epler.example",...(token?{cookie:"__Host-epler_session="+token}:{}),
  ...(method==="POST"?{"content-type":"application/json"}:{})
 },...(method==="POST"?{body:"{}"}:{})});
}
describe("authenticated Worker owner isolation",()=>{
 it("lists only the current owner's permission records",async()=>{
  const a="owner-a-session",b="owner-b-session"; owners.set(await hash(a),"owner-a"); owners.set(await hash(b),"owner-b");
  const {db,calls}=mockDb([
   {permission_id:"grant-a",owner_id:"owner-a",provider:"gmail",account_id:"a@test.invalid",data_categories_json:'["profile"]',purpose:"a",requested_duration_minutes:5,status:"denied",created_at:"2026-01-01"},
   {permission_id:"grant-b",owner_id:"owner-b",provider:"gmail",account_id:"b@test.invalid",data_categories_json:'["profile"]',purpose:"b",requested_duration_minutes:5,status:"approved",created_at:"2026-01-01"}
  ]);
  const res=await worker.fetch(req("/api/app-permissions",a),{MEDIA_DB:db} as Env,{} as ExecutionContext);
  expect(res.status).toBe(200);
  const body=await res.json() as {permissions:Array<{permissionId:string;accountId:string}>};
  expect(body.permissions.map(x=>x.permissionId)).toEqual(["grant-a"]);
  expect(body.permissions.some(x=>x.accountId==="b@test.invalid")).toBe(false);
  expect(calls.some(x=>x.sql.includes("WHERE owner_id = ?")&&x.values[0]==="owner-a")).toBe(true);
 });
 it("cannot deny another owner's permission ID",async()=>{
  const token="owner-a-action-session"; owners.set(await hash(token),"owner-a");
  const {db,calls}=mockDb([{permission_id:"11111111-1111-4111-8111-111111111111",owner_id:"owner-b",status:"pending",requested_duration_minutes:5}]);
  const res=await worker.fetch(req("/api/app-permissions/11111111-1111-4111-8111-111111111111/deny",token,"POST"),{MEDIA_DB:db} as Env,{} as ExecutionContext);
  expect(res.status).toBe(404);
  expect(calls.some(x=>x.sql.includes("permission_id = ? AND owner_id = ?")&&x.values[1]==="owner-a")).toBe(true);
  expect(calls.some(x=>x.sql.startsWith("UPDATE app_permissions"))).toBe(false);
 });
 it("rejects unauthenticated permission-list access",async()=>{
  const {db}=mockDb([]);
  const res=await worker.fetch(req("/api/app-permissions"),{MEDIA_DB:db} as Env,{} as ExecutionContext);
  expect(res.status).toBe(401);
 });
});
