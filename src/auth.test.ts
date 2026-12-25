import { describe, expect, it } from "vitest";
import { isSameOriginRequest, isValidOwnerPassword, isValidPasswordChange } from "./auth";

describe("EPLER owner authentication safeguards", () => {
  it("requires a strong minimum password length and bounds maximum length", () => {
    expect(isValidOwnerPassword("short")).toBe(false);
    expect(isValidOwnerPassword("correct-horse-battery")).toBe(true);
    expect(isValidOwnerPassword("x".repeat(129))).toBe(false);
  });

  it("accepts only exact HTTPS same-origin requests", () => {
    expect(isSameOriginRequest(new Request("https://epler.example/api/auth/login", {
      method: "POST", headers: { origin: "https://epler.example" }
    }))).toBe(true);
    expect(isSameOriginRequest(new Request("https://epler.example/api/auth/login", {
      method: "POST", headers: { origin: "https://evil.example" }
    }))).toBe(false);
    expect(isSameOriginRequest(new Request("https://epler.example/api/auth/login", {
      method: "POST"
    }))).toBe(false);
    expect(isSameOriginRequest(new Request("http://epler.example/api/auth/login", {
      method: "POST", headers: { origin: "http://epler.example" }
    }))).toBe(false);
  });
});

describe("EPLER password change validation", () => {
  it("requires a distinct new password meeting the owner password policy", () => {
    expect(isValidPasswordChange("current-password-123", "new-password-456")).toBe(true);
    expect(isValidPasswordChange("same-password-123", "same-password-123")).toBe(false);
    expect(isValidPasswordChange("", "new-password-456")).toBe(false);
    expect(isValidPasswordChange("current-password-123", "short")).toBe(false);
    expect(isValidPasswordChange("current-password-123", "x".repeat(129))).toBe(false);
  });
});
