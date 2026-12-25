import { describe, expect, it } from "vitest";
import { isSameOriginRequest, isValidOwnerPassword } from "./auth";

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
