import { describe, expect, it } from "vitest";
import { handleAuthRoutes, isSameOriginRequest, isValidLogoutPushToken, isValidOwnerPassword, isValidPasswordChange, requireSessionOwner } from "./auth";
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

describe("EPLER logout push-token validation", () => {
  it("accepts only bounded non-empty registration tokens", () => {
    expect(isValidLogoutPushToken("a".repeat(20))).toBe(true);
    expect(isValidLogoutPushToken("short")).toBe(false);
    expect(isValidLogoutPushToken("a".repeat(4097))).toBe(false);
    expect(isValidLogoutPushToken("a".repeat(20) + "\n")).toBe(false);
    expect(isValidLogoutPushToken(null)).toBe(false);
  });
});

describe("EPLER sign-out push-token cleanup", () => {
  it("removes only the signing-out owner's device token before revoking the session", async () => {
    const calls: Array<{ sql: string; values: unknown[] }> = [];
    const lookups: Array<{ sql: string; values: unknown[] }> = [];
    const db = {
      prepare(sql: string) {
        return {
          bind(...values: unknown[]) {
            return {
              first: async () => {
                if (sql.startsWith("SELECT owner_id FROM auth_sessions")) {
                  lookups.push({ sql, values });
                  return { owner_id: "owner-123" };
                }
                return null;
              },
              run: async () => {
                calls.push({ sql, values });
                return { success: true, meta: { changes: 1 } };
              }
            };
          }
        };
      }
    } as unknown as D1Database;
    const env = { MEDIA_DB: db } as Env;
    const pushToken = "f".repeat(160);
    const request = new Request("https://epler.example/api/auth/logout", {
      method: "POST",
      headers: {
        origin: "https://epler.example",
        cookie: "__Host-epler_session=" + "s".repeat(40),
        "content-type": "application/json"
      },
      body: JSON.stringify({ pushToken })
    });

    const response = await handleAuthRoutes(request, env, new URL(request.url));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ loggedOut: true, pushTokenUnregistered: true });
    expect(lookups[0].sql).toContain("SELECT owner_id FROM auth_sessions WHERE token_hash=? AND expires_at>? LIMIT 1");
    expect(Date.parse(lookups[0].values[1] as string)).toBeGreaterThan(0);
    expect(calls[0].sql).toContain("DELETE FROM market_alert_push_devices WHERE device_token=? AND owner_id=?");
    expect(calls[0].values).toEqual([pushToken, "owner-123"]);
    expect(calls[1].sql).toContain("DELETE FROM auth_sessions WHERE token_hash=?");
  });

  it("does not unregister a device token using an expired session", async () => {
    const calls: string[] = [];
    const db = {
      prepare(sql: string) {
        return {
          bind() {
            return {
              first: async () => null,
              run: async () => {
                calls.push(sql);
                return { success: true, meta: { changes: 1 } };
              }
            };
          }
        };
      }
    } as unknown as D1Database;
    const env = { MEDIA_DB: db } as Env;
    const request = new Request("https://epler.example/api/auth/logout", {
      method: "POST",
      headers: {
        origin: "https://epler.example",
        cookie: "__Host-epler_session=" + "s".repeat(40),
        "content-type": "application/json"
      },
      body: JSON.stringify({ pushToken: "f".repeat(160) })
    });

    const response = await handleAuthRoutes(request, env, new URL(request.url));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ loggedOut: true, pushTokenUnregistered: false });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain("DELETE FROM auth_sessions");
  });

  it("still revokes the login session when owner lookup for push cleanup fails", async () => {
    const deleted: string[] = [];
    const db = {
      prepare(sql: string) {
        return {
          bind() {
            return {
              first: async () => { throw new Error("session owner lookup unavailable"); },
              run: async () => {
                deleted.push(sql);
                return { success: true };
              }
            };
          }
        };
      }
    } as unknown as D1Database;
    const env = { MEDIA_DB: db } as Env;
    const request = new Request("https://epler.example/api/auth/logout", {
      method: "POST",
      headers: {
        origin: "https://epler.example",
        cookie: "__Host-epler_session=" + "s".repeat(40),
        "content-type": "application/json"
      },
      body: JSON.stringify({ pushToken: "f".repeat(160) })
    });

    const response = await handleAuthRoutes(request, env, new URL(request.url));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ loggedOut: true, pushTokenUnregistered: false });
    expect(deleted).toHaveLength(1);
    expect(deleted[0]).toContain("DELETE FROM auth_sessions");
  });

  it("still revokes the login session when push cleanup storage is unavailable", async () => {
    const deleted: string[] = [];
    const db = {
      prepare(sql: string) {
        return {
          bind() {
            return {
              first: async () => sql.startsWith("SELECT owner_id FROM auth_sessions")
                ? { owner_id: "owner-123" } : null,
              run: async () => {
                if (sql.includes("market_alert_push_devices")) throw new Error("push table unavailable");
                deleted.push(sql);
                return { success: true };
              }
            };
          }
        };
      }
    } as unknown as D1Database;
    const env = { MEDIA_DB: db } as Env;
    const request = new Request("https://epler.example/api/auth/logout", {
      method: "POST",
      headers: {
        origin: "https://epler.example",
        cookie: "__Host-epler_session=" + "s".repeat(40),
        "content-type": "application/json"
      },
      body: JSON.stringify({ pushToken: "f".repeat(160) })
    });

    const response = await handleAuthRoutes(request, env, new URL(request.url));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ loggedOut: true, pushTokenUnregistered: false });
    expect(deleted).toHaveLength(1);
    expect(deleted[0]).toContain("DELETE FROM auth_sessions");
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


describe("EPLER first-owner bootstrap throttling", () => {
  it("atomically counts failed setup-key attempts and throttles the eighth attempt", async () => {
    let failures = 0;
    let windowStartedAt = "";
    const db = {
      prepare(sql: string) {
        return {
          bind(...values: unknown[]) {
            if (sql.startsWith("DELETE FROM auth_login_limits")) {
              return { run: async () => ({ success: true }) };
            }
            if (sql.startsWith("INSERT INTO auth_login_limits")) {
              return {
                first: async () => {
                  const [, attemptedAt, , expiredBefore] = values as string[];
                  if (!windowStartedAt || windowStartedAt <= expiredBefore) {
                    failures = 1;
                    windowStartedAt = attemptedAt;
                  } else {
                    failures += 1;
                  }
                  return { failures };
                }
              };
            }
            throw new Error("Unexpected SQL in bootstrap throttle test: " + sql);
          }
        };
      }
    } as unknown as D1Database;
    const env = { MEDIA_DB: db, BOOTSTRAP_SETUP_KEY: "s".repeat(48) } as Env;

    for (let attempt = 1; attempt <= 7; attempt += 1) {
      const request = new Request("https://epler.example/api/auth/bootstrap", {
        method: "POST",
        headers: {
          origin: "https://epler.example",
          "cf-connecting-ip": "192.0.2.10",
          "x-epler-setup-key": "incorrect"
        }
      });
      const response = await handleAuthRoutes(request, env, new URL(request.url));
      expect(response.status).toBe(403);
    }

    const eighthRequest = new Request("https://epler.example/api/auth/bootstrap", {
      method: "POST",
      headers: {
        origin: "https://epler.example",
        "cf-connecting-ip": "192.0.2.10",
        "x-epler-setup-key": "incorrect"
      }
    });
    const eighthResponse = await handleAuthRoutes(eighthRequest, env, new URL(eighthRequest.url));
    expect(eighthResponse.status).toBe(429);
    await expect(eighthResponse.json()).resolves.toEqual({
      error: "Too many setup attempts. Wait 15 minutes and try again."
    });
  });
});


describe("EPLER sign-in throttling", () => {
  it("blocks sign-in when either atomic IP or account counter reaches the threshold", async () => {
    const statements: string[] = [];
    const db = {
      prepare(sql: string) {
        statements.push(sql);
        return {
          bind() {
            if (sql.startsWith("DELETE FROM auth_login_limits")) {
              return { run: async () => ({ success: true }) };
            }
            if (sql.startsWith("INSERT INTO auth_login_limits")) {
              return { first: async () => ({ failures: 8 }) };
            }
            throw new Error("Unexpected SQL in sign-in throttle test: " + sql);
          }
        };
      }
    } as unknown as D1Database;
    const env = { MEDIA_DB: db } as Env;
    const request = new Request("https://epler.example/api/auth/login", {
      method: "POST",
      headers: {
        origin: "https://epler.example",
        "content-type": "application/json",
        "cf-connecting-ip": "192.0.2.11"
      },
      body: JSON.stringify({ email: "owner@example.com", password: "correct-horse-battery" })
    });

    const response = await handleAuthRoutes(request, env, new URL(request.url));
    expect(response.status).toBe(429);
    expect(statements.filter(sql => sql.startsWith("INSERT INTO auth_login_limits"))).toHaveLength(2);
    expect(statements.filter(sql => sql.includes("ON CONFLICT") && sql.includes("RETURNING failures"))).toHaveLength(2);
  });
});

describe("EPLER session expiry enforcement", () => {
  it("rejects an expired session using the database expiry predicate", async () => {
    let query = "";
    let values: unknown[] = [];
    const db = {
      prepare(sql: string) {
        query = sql;
        return {
          bind(...bound: unknown[]) {
            values = bound;
            return { first: async () => null };
          }
        };
      }
    } as unknown as D1Database;
    const env = { MEDIA_DB: db } as Env;
    const request = new Request("https://epler.example/api/auth/session", {
      method: "GET",
      headers: { cookie: "__Host-epler_session=" + "x".repeat(43) }
    });

    const result = await requireSessionOwner(request, env);
    expect(result instanceof Response).toBe(true);
    if (result instanceof Response) {
      expect(result.status).toBe(401);
      await expect(result.json()).resolves.toEqual({ error: "Your session expired. Sign in again." });
    }
    expect(query).toContain("s.expires_at>?");
    expect(query).toContain("s.token_hash=?");
    expect(values).toHaveLength(2);
    expect(typeof values[0]).toBe("string");
    expect(Date.parse(values[1] as string)).not.toBeNaN();
  });

  it("returns only the owner linked to a valid unexpired session", async () => {
    let query = "";
    const db = {
      prepare(sql: string) {
        query = sql;
        return {
          bind() {
            return { first: async () => ({ owner_id: "owner-session-verified" }) };
          }
        };
      }
    } as unknown as D1Database;
    const env = { MEDIA_DB: db } as Env;
    const request = new Request("https://epler.example/api/auth/session", {
      method: "GET",
      headers: { cookie: "__Host-epler_session=" + "y".repeat(43) }
    });

    await expect(requireSessionOwner(request, env)).resolves.toEqual({ ownerId: "owner-session-verified" });
    expect(query).toContain("JOIN auth_users u ON u.user_id=s.owner_id");
    expect(query).toContain("s.expires_at>?");
  });
});

describe("EPLER registration and sign-in input validation", () => {
  it("rejects invalid first-owner details before writing an account", async () => {
    const statements: string[] = [];
    const db = {
      prepare(sql: string) {
        statements.push(sql);
        return {
          bind() {
            return { run: async () => ({ success: true }) };
          }
        };
      }
    } as unknown as D1Database;
    const env = { MEDIA_DB: db, BOOTSTRAP_SETUP_KEY: "k".repeat(48) } as Env;
    const request = new Request("https://epler.example/api/auth/bootstrap", {
      method: "POST",
      headers: {
        origin: "https://epler.example",
        "x-epler-setup-key": "k".repeat(48),
        "content-type": "application/json"
      },
      body: JSON.stringify({ email: "not-an-email", password: "short" })
    });

    const response = await handleAuthRoutes(request, env, new URL(request.url));
    expect(response.status).toBe(400);
    expect(statements.some(sql => sql.startsWith("INSERT INTO auth_users"))).toBe(false);
    await expect(response.json()).resolves.toEqual({
      error: "Use a valid email and a password of 12–128 characters."
    });
  });

  it("rejects missing and oversized sign-in credentials before database access", async () => {
    const db = {
      prepare() {
        throw new Error("Database must not be queried for invalid credentials.");
      }
    } as unknown as D1Database;
    const env = { MEDIA_DB: db } as Env;
    const cases = [
      { email: "", password: "valid-password-123" },
      { email: "owner@example.com", password: "x".repeat(129) }
    ];

    for (const credentials of cases) {
      const request = new Request("https://epler.example/api/auth/login", {
        method: "POST",
        headers: { origin: "https://epler.example", "content-type": "application/json" },
        body: JSON.stringify(credentials)
      });
      const response = await handleAuthRoutes(request, env, new URL(request.url));
      expect(response.status).toBe(400);
      await expect(response.json()).resolves.toEqual({ error: "Enter your email and password." });
    }
  });

  it("rejects oversized declared authentication request bodies", async () => {
    const db = {
      prepare() {
        throw new Error("Database must not be queried for an oversized body.");
      }
    } as unknown as D1Database;
    const env = { MEDIA_DB: db } as Env;
    const request = new Request("https://epler.example/api/auth/login", {
      method: "POST",
      headers: {
        origin: "https://epler.example",
        "content-type": "application/json",
        "content-length": "4097"
      },
      body: "{}"
    });

    const response = await handleAuthRoutes(request, env, new URL(request.url));
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ error: "Enter your email and password." });
  });
});

describe("EPLER password change session safety", () => {
  it("does not revoke sessions or change credentials when the current password is wrong", async () => {
    const statements: string[] = [];
    const db = {
      prepare(sql: string) {
        statements.push(sql);
        return {
          bind() {
            return {
              first: async () => {
                if (sql.includes("FROM auth_sessions s JOIN auth_users")) {
                  return { owner_id: "owner-password-test" };
                }
                if (sql === "SELECT password_hash FROM auth_users WHERE user_id=?") {
                  return { password_hash: "unsupported-hash-format" };
                }
                return null;
              },
              run: async () => ({ success: true, meta: { changes: 1 } })
            };
          }
        };
      },
      batch: async () => { throw new Error("Credential writes must not occur."); }
    } as unknown as D1Database;
    const env = { MEDIA_DB: db } as Env;
    const request = new Request("https://epler.example/api/auth/password", {
      method: "POST",
      headers: {
        origin: "https://epler.example",
        cookie: "__Host-epler_session=" + "p".repeat(43),
        "content-type": "application/json"
      },
      body: JSON.stringify({
        currentPassword: "incorrect-current-password",
        newPassword: "new-strong-password-456"
      })
    });

    const response = await handleAuthRoutes(request, env, new URL(request.url));
    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({ error: "Current password is incorrect." });
    expect(statements.some(sql => sql.startsWith("UPDATE auth_users"))).toBe(false);
    expect(statements.some(sql => sql.startsWith("DELETE FROM auth_sessions"))).toBe(false);
  });
});
