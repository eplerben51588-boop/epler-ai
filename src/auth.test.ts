import { describe, expect, it } from "vitest";
import { isSameOriginRequest, isValidOwnerPassword, isValidPasswordChange, requireSessionOwner } from "./auth";
import type { Env } from "./types";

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


describe("EPLER private API session gate", () => {
  it("rejects chat-style same-origin requests without an owner session", async () => {
    const env = { MEDIA_DB: {} as D1Database } as Env;
    const request = new Request("https://epler.example/api/chat", {
      method: "POST",
      headers: { origin: "https://epler.example", "content-type": "application/json" },
      body: JSON.stringify({ messages: [{ role: "user", content: "Hello" }] })
    });
    const result = await requireSessionOwner(request, env);
    expect(result instanceof Response).toBe(true);
    if (result instanceof Response) {
      expect(result.status).toBe(401);
      await expect(result.json()).resolves.toEqual({ error: "Sign in to EPLER AI first." });
    }
  });

  it("rejects cross-origin requests before checking the session", async () => {
    const env = { MEDIA_DB: {} as D1Database } as Env;
    const request = new Request("https://epler.example/api/chat", {
      method: "POST",
      headers: { origin: "https://attacker.example" },
      body: "{}"
    });
    const result = await requireSessionOwner(request, env);
    expect(result instanceof Response).toBe(true);
    if (result instanceof Response) expect(result.status).toBe(403);
  });
});
