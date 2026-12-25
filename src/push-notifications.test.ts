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
