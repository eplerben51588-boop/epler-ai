import { describe, expect, it } from "vitest";
import { isValidFirebaseRegistrationToken } from "./push-notifications";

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
