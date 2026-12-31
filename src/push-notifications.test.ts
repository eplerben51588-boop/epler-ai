import { describe, expect, it } from "vitest";
import { buildMarketAlertPushData, handlePushNotificationRoutes, isUnregisteredFirebaseToken, isValidFirebaseRegistrationToken, processMarketAlertPushDeliveries, PUSH_DELIVERY_PRUNE_SQL, PUSH_DELIVERY_SELECT_SQL, DELETE_INVALID_TOKEN_SQL } from "./push-notifications";

describe("safe Android market alert payload",()=>{
  it("marks the notification as an informational market alert and explicitly says no trade was placed",()=>{
    const payload=buildMarketAlertPushData({
      alert_id:"alert-1",market:"crypto",symbol:"BTC/USD",direction:"buy_watch",score:87
    });
    expect(payload.type).toBe("market_opportunity");
    expect(payload.alertId).toBe("alert-1");
    expect(payload.title).toContain("BUY WATCH");
    expect(payload.body).toContain("No trade was placed.");
    expect(payload.direction).toBe("buy_watch");
  });
  it("uses a bounded, known watch label for non-buy alert directions",()=>{
    const payload=buildMarketAlertPushData({
      alert_id:"alert-2",market:"forex",symbol:"EUR/USD",direction:"sell_watch",score:61
    });
    expect(payload.title).toContain("SELL WATCH");
    expect(payload.type).toBe("market_opportunity");
  });
});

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
    const env={MEDIA_DB:db} as unknown as Env;
    const token="f".repeat(160);
    const request=new Request("https://epler.example/api/market-alerts/push-token",{
      method:"POST",
      headers:{origin:"https://epler.example",cookie:"__Host-epler_session="+"s".repeat(43),"content-type":"application/json"},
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
    const env={MEDIA_DB:db} as unknown as Env;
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
      method:"POST",headers:{origin:"https://attacker.example",cookie:"__Host-epler_session="+"s".repeat(43),"content-type":"application/json"},
      body:JSON.stringify({token:"f".repeat(160)})
    });
    const response=await handlePushNotificationRoutes(request,{MEDIA_DB:db} as unknown as Env,new URL(request.url));
    expect(response.status).toBe(403);
    expect(batches).toHaveLength(0);
  });

  it("rejects unexpected request fields before registration or deletion writes",async()=>{
    const token="f".repeat(160);
    const {db,batches}=registrationDb("owner-1");
    const headers={origin:"https://epler.example",cookie:"__Host-epler_session="+"s".repeat(43),"content-type":"application/json"};
    const post=new Request("https://epler.example/api/market-alerts/push-token",{
      method:"POST",headers,body:JSON.stringify({token,ownerId:"attacker"})
    });
    const postResponse=await handlePushNotificationRoutes(post,{MEDIA_DB:db} as unknown as Env,new URL(post.url));
    expect(postResponse.status).toBe(400);
    const del=new Request("https://epler.example/api/market-alerts/push-token",{
      method:"DELETE",headers,body:JSON.stringify({token,ownerId:"attacker"})
    });
    const deleteResponse=await handlePushNotificationRoutes(del,{MEDIA_DB:db} as unknown as Env,new URL(del.url));
    expect(deleteResponse.status).toBe(400);
    expect(batches).toHaveLength(0);
  });

  it("rejects JSON primitives and arrays without attempting property access",async()=>{
    const {db,batches}=registrationDb("owner-1");
    const headers={origin:"https://epler.example",cookie:"__Host-epler_session="+"s".repeat(43),"content-type":"application/json"};
    for(const body of ["null","[]","false","42",JSON.stringify("token")]){
      const request=new Request("https://epler.example/api/market-alerts/push-token",{method:"POST",headers,body});
      const response=await handlePushNotificationRoutes(request,{MEDIA_DB:db} as unknown as Env,new URL(request.url));
      expect(response.status).toBe(400);
    }
    expect(batches).toHaveLength(0);
  });

  it("measures request limits in UTF-8 bytes for multibyte payloads",async()=>{
    const {db,batches}=registrationDb("owner-1");
    const headers={origin:"https://epler.example",cookie:"__Host-epler_session="+"s".repeat(43),"content-type":"application/json"};
    const body=JSON.stringify({token:"x".repeat(20),note:"💠".repeat(2100)});
    const request=new Request("https://epler.example/api/market-alerts/push-token",{method:"POST",headers,body});
    const response=await handlePushNotificationRoutes(request,{MEDIA_DB:db} as unknown as Env,new URL(request.url));
    expect(response.status).toBe(413);
    expect(batches).toHaveLength(0);
  });

  it("rejects malformed JSON, oversized bodies, and invalid tokens",async()=>{
    const {db,batches}=registrationDb("owner-1");
    const headers={origin:"https://epler.example",cookie:"__Host-epler_session="+"s".repeat(43),"content-type":"application/json"};
    const malformed=await handlePushNotificationRoutes(new Request("https://epler.example/api/market-alerts/push-token",{method:"POST",headers,body:"{"}),{MEDIA_DB:db} as unknown as Env,new URL("https://epler.example/api/market-alerts/push-token"));
    expect(malformed.status).toBe(400);
    const oversized=await handlePushNotificationRoutes(new Request("https://epler.example/api/market-alerts/push-token",{method:"POST",headers,body:"x".repeat(8193)}),{MEDIA_DB:db} as unknown as Env,new URL("https://epler.example/api/market-alerts/push-token"));
    expect(oversized.status).toBe(413);
    const invalid=await handlePushNotificationRoutes(new Request("https://epler.example/api/market-alerts/push-token",{method:"POST",headers,body:JSON.stringify({token:"short"})}),{MEDIA_DB:db} as unknown as Env,new URL("https://epler.example/api/market-alerts/push-token"));
    expect(invalid.status).toBe(400);
    expect(batches).toHaveLength(0);
  });
});


describe("50-case FCM input and error regression matrix",()=>{
  const invalidTokens = [
    "", "x", "x".repeat(2), "x".repeat(3), "x".repeat(4),
    "x".repeat(5), "x".repeat(6), "x".repeat(7), "x".repeat(8), "x".repeat(9),
    "x".repeat(10), "x".repeat(11), "x".repeat(12), "x".repeat(13), "x".repeat(14),
    "x".repeat(15), "x".repeat(16), "x".repeat(17), "x".repeat(18), "x".repeat(19),
    "x".repeat(4097), "x".repeat(100)+"\t", "x".repeat(100)+"\n",
    "x".repeat(100)+"\u0000", "x".repeat(100)+"\u007f"
  ];
  it.each(invalidTokens.map((value,index)=>({value,index:index+1})))(
    "rejects invalid registration token case $index",
    ({value})=>expect(isValidFirebaseRegistrationToken(value)).toBe(false)
  );

  const invalidFcmErrors = [
    [400,"{",false],[400,"",false],[400,"null",false],[400,"[]",false],[400,"{}",false],
    [400,'{"error":{"status":"INVALID_ARGUMENT"}}',false],
    [400,'{"error":{"status":"PERMISSION_DENIED"}}',false],
    [400,'{"error":{"status":"NOT_FOUND"}}',false],
    [400,'{"error":{"details":[{"errorCode":"INVALID_ARGUMENT"}]}}',false],
    [400,'{"error":{"details":[{"errorCode":"SENDER_ID_MISMATCH"}]}}',false],
    [404,'{"error":{"status":"NOT_FOUND"}}',false],
    [404,'{"error":{"status":"PERMISSION_DENIED"}}',false],
    [404,'{"error":{"details":[{"errorCode":"INVALID_ARGUMENT"}]}}',false],
    [401,'{"error":{"status":"UNREGISTERED"}}',false],
    [403,'{"error":{"status":"UNREGISTERED"}}',false],
    [429,'{"error":{"status":"UNREGISTERED"}}',false],
    [500,'{"error":{"status":"UNREGISTERED"}}',false],
    [503,'{"error":{"status":"UNREGISTERED"}}',false],
    [200,'{"error":{"status":"UNREGISTERED"}}',false],
    [204,'{"error":{"status":"UNREGISTERED"}}',false],
    [400,'{"error":{"status":"UNREGISTERED"}}',true],
    [404,'{"error":{"status":"UNREGISTERED"}}',true],
    [400,'{"error":{"details":[{"errorCode":"UNREGISTERED"}]}}',true],
    [404,'{"error":{"details":[{"errorCode":"UNREGISTERED"}]}}',true],
    [404,'{"error":{"details":[{"errorCode":"UNREGISTERED"},{"errorCode":"INVALID_ARGUMENT"}]}}',true]
  ] as const;
  it.each(invalidFcmErrors.map(([status,body,expected],index)=>({status,body,expected,index:index+26})))(
    "classifies FCM response case $index safely",
    ({status,body,expected})=>expect(isUnregisteredFirebaseToken(status,body)).toBe(expected)
  );
});


describe("push outbox account isolation",()=>{
  it("selects deliveries only when the current device owner matches the alert owner",()=>{
    expect(PUSH_DELIVERY_SELECT_SQL).toContain("JOIN market_alert_push_devices p");
    expect(PUSH_DELIVERY_SELECT_SQL).toContain("p.device_token=d.device_token AND p.owner_id=a.owner_id");
    expect(PUSH_DELIVERY_SELECT_SQL).toContain("a.owner_id");
  });

  it("prunes queued deliveries whose device token no longer belongs to the alert owner",()=>{
    expect(PUSH_DELIVERY_PRUNE_SQL).toContain("DELETE FROM market_alert_push_deliveries");
    expect(PUSH_DELIVERY_PRUNE_SQL).toContain("p.owner_id=a.owner_id");
    expect(PUSH_DELIVERY_PRUNE_SQL).toContain("NOT EXISTS");
  });

  it("removes an invalid FCM token only for the alert's owner",()=>{
    expect(DELETE_INVALID_TOKEN_SQL).toBe("DELETE FROM market_alert_push_devices WHERE device_token=? AND owner_id=?");
  });
});


describe("push outbox maintenance without FCM configuration", () => {
  it("still prunes orphaned and expires stale pending rows before returning", async () => {
    const statements: string[] = [];
    const db = {
      prepare(statement: string) {
        statements.push(statement);
        return { run: async () => ({ meta: { changes: 0 } }), bind() { return { run: async () => ({ meta: { changes: 0 } }) }; } };
      }
    } as unknown as D1Database;
    const result = await processMarketAlertPushDeliveries(
      { MEDIA_DB: db } as unknown as Env,
      new Date("2026-12-28T12:00:00.000Z")
    );
    expect(statements[0]).toBe(PUSH_DELIVERY_PRUNE_SQL);
    expect(statements[1]).toContain("SET status='failed'");
    expect(result).toEqual({ sent: 0, failed: 0, pending: 0 });
  });
});
