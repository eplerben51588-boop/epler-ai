import { describe, expect, it } from "vitest";
import { isUnregisteredFirebaseToken, isValidFirebaseRegistrationToken } from "./push-notifications";

describe("Firebase registration token validation",()=>{
  it("accepts a plausible bounded Firebase token",()=>{
    expect(isValidFirebaseRegistrationToken("fcm:"+ "A".repeat(160))).toBe(true);
  });
  it("rejects short, oversized, or whitespace-containing values",()=>{
    expect(isValidFirebaseRegistrationToken("short")).toBe(false);
    expect(isValidFirebaseRegistrationToken("A".repeat(4097))).toBe(false);
    expect(isValidFirebaseRegistrationToken("A".repeat(100)+" ")).toBe(false);
  });
});

describe("Firebase invalid-token response classification",()=>{
  it("removes a token only when FCM explicitly reports UNREGISTERED",()=>{
    expect(isUnregisteredFirebaseToken(404,JSON.stringify({error:{status:"UNREGISTERED"}}))).toBe(true);
    expect(isUnregisteredFirebaseToken(400,JSON.stringify({error:{details:[{errorCode:"UNREGISTERED"}]}}))).toBe(true);
  });
  it("does not remove tokens for generic not-found, bad-request, or server errors",()=>{
    expect(isUnregisteredFirebaseToken(404,JSON.stringify({error:{status:"NOT_FOUND"}}))).toBe(false);
    expect(isUnregisteredFirebaseToken(400,JSON.stringify({error:{status:"INVALID_ARGUMENT"}}))).toBe(false);
    expect(isUnregisteredFirebaseToken(500,JSON.stringify({error:{status:"UNREGISTERED"}}))).toBe(false);
  });
});


describe("owner-safe device token registration",()=> {
  function registrationDb(ownerId:string|null) {
    const batches: Array<Array<{sql:string;values:unknown[]}>> = [];
    const db = {
      prepare(sql:string) {
        return { bind(...values:unknown[]) {
          return {
            first: async () => ownerId ? { owner_id: ownerId } : null,
            run: async () => ({ success:true, meta:{changes:1} }),
            statement: { sql, values }
          };
        }};
      },
      batch: async (statements:Array<{statement?:{sql:string;values:unknown[]}}>) => {
        batches.push(statements.map(s=>s.statement!));
        return [];
      }
    } as unknown as D1Database;
    return {db,batches};
  }

  it("removes queued alerts from the previous owner before assigning a token to a new owner",async()=>{
    const {db,batches}=registrationDb("owner-new");
    const env={MEDIA_DB:db} as Env;
    const token="f".repeat(160);
    const request=new Request("https://epler.example/api/market-alerts/push-token",{
      method:"POST",
      headers:{origin:"https://epler.example",cookie:"__Host-epler_session="+"s".repeat(40),"content-type":"application/json"},
      body:JSON.stringify({token})
    });
    const response=await handlePushNotificationRoutes(request,env,new URL(request.url));
    expect(response.status).toBe(201);
    expect(batches).toHaveLength(1);
    expect(batches[0]).toHaveLength(2);
    expect(batches[0][0].sql).toContain("DELETE FROM market_alert_push_deliveries");
    expect(batches[0][0].sql).toContain("owner_id<>?");
    expect(batches[0][0].values).toEqual([token,"owner-new"]);
    expect(batches[0][1].sql).toContain("ON CONFLICT(device_token) DO UPDATE SET owner_id=excluded.owner_id");
    expect(batches[0][1].values).toEqual([token,"owner-new",expect.any(String),expect.any(String)]);
  });

  it("does not run registration writes when the owner session is absent",async()=>{
    const {db,batches}=registrationDb(null);
    const env={MEDIA_DB:db} as Env;
    const request=new Request("https://epler.example/api/market-alerts/push-token",{
      method:"POST",headers:{origin:"https://epler.example","content-type":"application/json"},
      body:JSON.stringify({token:"f".repeat(160)})
    });
    const response=await handlePushNotificationRoutes(request,env,new URL(request.url));
    expect(response.status).toBe(401);
    expect(batches).toHaveLength(0);
  });

  it("rejects cross-origin registration before any database write",async()=>{
    const {db,batches}=registrationDb("owner-1");
    const request=new Request("https://epler.example/api/market-alerts/push-token",{
      method:"POST",headers:{origin:"https://attacker.example",cookie:"__Host-epler_session="+"s".repeat(40),"content-type":"application/json"},
      body:JSON.stringify({token:"f".repeat(160)})
    });
    const response=await handlePushNotificationRoutes(request,{MEDIA_DB:db} as Env,new URL(request.url));
    expect(response.status).toBe(403);
    expect(batches).toHaveLength(0);
  });

  it("rejects malformed JSON, oversized bodies, and invalid tokens",async()=>{
    const {db,batches}=registrationDb("owner-1");
    const headers={origin:"https://epler.example",cookie:"__Host-epler_session="+"s".repeat(40),"content-type":"application/json"};
    const malformed=await handlePushNotificationRoutes(new Request("https://epler.example/api/market-alerts/push-token",{method:"POST",headers,body:"{"}),{MEDIA_DB:db} as Env,new URL("https://epler.example/api/market-alerts/push-token"));
    expect(malformed.status).toBe(400);
    const oversized=await handlePushNotificationRoutes(new Request("https://epler.example/api/market-alerts/push-token",{method:"POST",headers,body:"x".repeat(8193)}),{MEDIA_DB:db} as Env,new URL("https://epler.example/api/market-alerts/push-token"));
    expect(oversized.status).toBe(413);
    const invalid=await handlePushNotificationRoutes(new Request("https://epler.example/api/market-alerts/push-token",{method:"POST",headers,body:JSON.stringify({token:"short"})}),{MEDIA_DB:db} as Env,new URL("https://epler.example/api/market-alerts/push-token"));
    expect(invalid.status).toBe(400);
    expect(batches).toHaveLength(0);
  });
});
