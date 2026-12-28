import { describe, expect, it } from "vitest";
import { handleAuthRoutes, isSameOriginRequest, isValidLogoutPushToken, isValidOwnerPassword, isValidPasswordChange, requireSessionOwner } from "./auth";
import type { Env } from "./types";

type AuthTestUser = { user_id: string; email: string; password_hash: string };
type AuthTestSession = { session_id: string; owner_id: string; token_hash: string; created_at: string; expires_at: string };

function createAuthTestDatabase() {
  const state: {
    user: AuthTestUser | null;
    sessions: AuthTestSession[];
    loginAttempts: Map<string, number>;
    setupClaimed: boolean;
    lastChanges: number;
  } = {
    user: null,
    sessions: [],
    loginAttempts: new Map(),
    setupClaimed: false,
    lastChanges: 0
  };

  const execute = (sql: string, values: unknown[]) => {
    if (sql.startsWith("UPDATE auth_setup SET completed_at")) {
      const changed = !state.setupClaimed && !state.user;
      state.setupClaimed = state.setupClaimed || changed;
      state.lastChanges = changed ? 1 : 0;
      return;
    }
    if (sql.startsWith("INSERT INTO auth_users")) {
      if (state.lastChanges === 1 && !state.user) {
        const [user_id, email, password_hash] = values as string[];
        state.user = { user_id, email, password_hash };
        state.lastChanges = 1;
      } else {
        state.lastChanges = 0;
      }
      return;
    }
    if (sql.startsWith("UPDATE auth_users SET password_hash")) {
      const [password_hash, , user_id] = values as string[];
      if (state.user?.user_id === user_id) {
        state.user.password_hash = password_hash;
        state.lastChanges = 1;
      } else state.lastChanges = 0;
      return;
    }
    if (sql.startsWith("DELETE FROM auth_sessions WHERE owner_id=?")) {
      const [ownerId] = values as string[];
      const before = state.sessions.length;
      state.sessions = state.sessions.filter(session => session.owner_id !== ownerId);
      state.lastChanges = before - state.sessions.length;
      return;
    }
    if (sql.startsWith("DELETE FROM auth_sessions WHERE token_hash=?")) {
      const [tokenHash] = values as string[];
      const before = state.sessions.length;
      state.sessions = state.sessions.filter(session => session.token_hash !== tokenHash);
      state.lastChanges = before - state.sessions.length;
      return;
    }
    if (sql.startsWith("DELETE FROM auth_sessions WHERE expires_at<=")) {
      const [expiredAt] = values as string[];
      const before = state.sessions.length;
      state.sessions = state.sessions.filter(session => session.expires_at > expiredAt);
      state.lastChanges = before - state.sessions.length;
      return;
    }
    if (sql.startsWith("DELETE FROM auth_login_limits WHERE ip_hash IN")) {
      for (const key of values as string[]) state.loginAttempts.delete(key);
      state.lastChanges = 1;
      return;
    }
    if (sql.startsWith("DELETE FROM auth_login_limits WHERE ip_hash=?")) {
      state.loginAttempts.delete(String(values[0]));
      state.lastChanges = 1;
      return;
    }
    state.lastChanges = 0;
  };

  const database = {
    prepare(sql: string) {
      return {
        bind(...values: unknown[]) {
          return {
            sql,
            values,
            first: async <T>() => {
              let result: unknown = null;
              if (sql.startsWith("INSERT INTO auth_login_limits")) {
                const key = String(values[0]);
                const failures = (state.loginAttempts.get(key) || 0) + 1;
                state.loginAttempts.set(key, failures);
                result = { failures };
              } else if (sql.startsWith("SELECT user_id FROM auth_users WHERE email=?")) {
                const user = state.user;
                result = user && user.email === values[0] ? { user_id: user.user_id } : null;
              } else if (sql.startsWith("SELECT user_id,password_hash FROM auth_users WHERE email=?")) {
                const user = state.user;
                result = user && user.email === values[0]
                  ? { user_id: user.user_id, password_hash: user.password_hash } : null;
              } else if (sql.startsWith("SELECT s.owner_id FROM auth_sessions")) {
                const [tokenHash, now] = values as string[];
                const session = state.sessions.find(item => item.token_hash === tokenHash && item.expires_at > now);
                const user = state.user;
                result = session && user && user.user_id === session.owner_id ? { owner_id: session.owner_id } : null;
              } else if (sql.startsWith("SELECT session_id FROM auth_sessions WHERE token_hash=? AND owner_id=?")) {
                const [tokenHash, ownerId, now] = values as string[];
                const session = state.sessions.find(item => item.token_hash === tokenHash && item.owner_id === ownerId && item.expires_at > now);
                result = session ? { session_id: session.session_id } : null;
              } else if (sql.startsWith("SELECT email FROM auth_users WHERE user_id=?")) {
                const user = state.user;
                result = user && user.user_id === values[0] ? { email: user.email } : null;
              } else if (sql.startsWith("SELECT password_hash FROM auth_users WHERE user_id=?")) {
                const user = state.user;
                result = user && user.user_id === values[0] ? { password_hash: user.password_hash } : null;
              }
              return (result ?? null) as T | null;
            },
            all: async <T>() => {
              if (sql.startsWith("SELECT session_id, created_at, expires_at FROM auth_sessions")) {
                const [ownerId, now] = values as string[];
                return { results: state.sessions.filter(session => session.owner_id === ownerId && session.expires_at > now)
                  .map(session => ({ session_id: session.session_id, created_at: session.created_at, expires_at: session.expires_at })) as T[] };
              }
              return { results: [] as T[] };
            },
            run: async () => {
              if (sql.startsWith("DELETE FROM auth_sessions WHERE session_id=? AND owner_id=?")) {
                const [sessionId, ownerId] = values as string[];
                const before = state.sessions.length;
                state.sessions = state.sessions.filter(session => session.session_id !== sessionId || session.owner_id !== ownerId);
                state.lastChanges = before - state.sessions.length;
              } else if (sql.startsWith("INSERT INTO auth_sessions")) {
                const [session_id, owner_id, token_hash, created_at, expires_at] = values as string[];
                state.sessions.push({ session_id, owner_id, token_hash, created_at, expires_at });
                state.lastChanges = 1;
              } else {
                execute(sql, values);
              }
              return { success: true, meta: { changes: state.lastChanges } };
            }
          };
        }
      };
    },
    async batch(statements: Array<{ sql: string; values: unknown[] }>) {
      for (const statement of statements) execute(statement.sql, statement.values);
      return [];
    }
  };

  return { db: database as unknown as D1Database, state };
}

function sessionCookie(response: Response): string {
  const value = response.headers.get("set-cookie")?.split(";")[0];
  if (!value) throw new Error("Expected an authentication session cookie.");
  return value;
}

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


describe("EPLER authentication route and session lifecycle", () => {
  it("bootstraps the first owner, authenticates the session, logs in, and rotates sessions on password change", async () => {
    const { db, state } = createAuthTestDatabase();
    const env = { MEDIA_DB: db, BOOTSTRAP_SETUP_KEY: "b".repeat(48) } as Env;
    const origin = "https://epler.example";
    const password = "correct-horse-battery";
    const bootstrapRequest = new Request(origin + "/api/auth/bootstrap", {
      method: "POST",
      headers: {
        origin,
        "content-type": "application/json",
        "x-epler-setup-key": "b".repeat(48),
        "cf-connecting-ip": "192.0.2.20"
      },
      body: JSON.stringify({ email: "Owner@Example.com", password })
    });

    const bootstrap = await handleAuthRoutes(bootstrapRequest, env, new URL(bootstrapRequest.url));
    expect(bootstrap.status).toBe(201);
    expect(bootstrap.headers.get("cache-control")).toBe("no-store");
    expect(bootstrap.headers.get("set-cookie")).toContain("__Host-epler_session=");
    expect(bootstrap.headers.get("set-cookie")).toContain("Secure; HttpOnly; SameSite=Strict");
    expect(state.user?.email).toBe("owner@example.com");
    expect(state.user?.password_hash).toMatch(/^pbkdf2-sha256\$100000\$/);
    expect(state.user?.password_hash).not.toContain(password);
    expect(state.sessions).toHaveLength(1);

    const firstCookie = sessionCookie(bootstrap);
    const sessionRequest = new Request(origin + "/api/auth/session", {
      headers: { cookie: firstCookie }
    });
    const sessionResponse = await handleAuthRoutes(sessionRequest, env, new URL(sessionRequest.url));
    await expect(sessionResponse.json()).resolves.toEqual({ authenticated: true, email: "owner@example.com" });

    const loginRequest = new Request(origin + "/api/auth/login", {
      method: "POST",
      headers: {
        origin,
        "content-type": "application/json",
        "cf-connecting-ip": "192.0.2.21"
      },
      body: JSON.stringify({ email: "OWNER@example.com", password })
    });
    const login = await handleAuthRoutes(loginRequest, env, new URL(loginRequest.url));
    expect(login.status).toBe(200);
    expect(login.headers.get("set-cookie")).toContain("HttpOnly; SameSite=Strict");
    const loginCookie = sessionCookie(login);
    expect(state.sessions).toHaveLength(2);

    const sessionsRequest = new Request(origin + "/api/auth/sessions", { headers: { cookie: loginCookie } });
    const sessionsResponse = await handleAuthRoutes(sessionsRequest, env, new URL(sessionsRequest.url));
    expect(sessionsResponse.status).toBe(200);
    const listed = await sessionsResponse.json() as { sessions: Array<{ sessionId: string; current: boolean }> };
    expect(listed.sessions).toHaveLength(2);
    expect(listed.sessions.filter(session => session.current)).toHaveLength(1);
    const currentSessionId = listed.sessions.find(session => session.current)!.sessionId;
    const currentRevokeRequest = new Request(origin + "/api/auth/sessions/revoke", {
      method: "POST", headers: { origin, cookie: loginCookie, "content-type": "application/json" },
      body: JSON.stringify({ sessionId: currentSessionId })
    });
    const currentRevoke = await handleAuthRoutes(currentRevokeRequest, env, new URL(currentRevokeRequest.url));
    expect(currentRevoke.status).toBe(400);
    await expect(currentRevoke.json()).resolves.toMatchObject({ error: "Use Sign out to end your current session." });
    const foreignSessionId = "11111111-1111-4111-8111-111111111111";
    state.sessions.push({ session_id: foreignSessionId, owner_id: "another-owner", token_hash: "foreign-token-hash",
      created_at: new Date().toISOString(), expires_at: new Date(Date.now() + 60_000).toISOString() });
    const foreignRevokeRequest = new Request(origin + "/api/auth/sessions/revoke", {
      method: "POST", headers: { origin, cookie: loginCookie, "content-type": "application/json" },
      body: JSON.stringify({ sessionId: foreignSessionId })
    });
    const foreignRevoke = await handleAuthRoutes(foreignRevokeRequest, env, new URL(foreignRevokeRequest.url));
    expect(foreignRevoke.status).toBe(404);
    expect(state.sessions.some(session => session.session_id === foreignSessionId)).toBe(true);
    state.sessions = state.sessions.filter(session => session.session_id !== foreignSessionId);
    const revokeRequest = new Request(origin + "/api/auth/sessions/revoke", {
      method: "POST", headers: { origin, cookie: loginCookie, "content-type": "application/json" },
      body: JSON.stringify({ sessionId: listed.sessions.find(session => !session.current)!.sessionId })
    });
    const revoked = await handleAuthRoutes(revokeRequest, env, new URL(revokeRequest.url));
    expect(revoked.status).toBe(200);
    await expect(revoked.json()).resolves.toMatchObject({ revoked: true });
    expect(state.sessions).toHaveLength(1);

    const changeRequest = new Request(origin + "/api/auth/password", {
      method: "POST",
      headers: {
        origin,
        cookie: loginCookie,
        "content-type": "application/json"
      },
      body: JSON.stringify({ currentPassword: password, newPassword: "new-correct-horse-battery" })
    });
    const changed = await handleAuthRoutes(changeRequest, env, new URL(changeRequest.url));
    expect(changed.status).toBe(200);
    await expect(changed.json()).resolves.toEqual({ passwordChanged: true, sessionsRevoked: true });
    expect(state.sessions).toHaveLength(1);

    const oldSessionRequest = new Request(origin + "/api/auth/session", {
      headers: { cookie: firstCookie }
    });
    const oldSession = await handleAuthRoutes(oldSessionRequest, env, new URL(oldSessionRequest.url));
    await expect(oldSession.json()).resolves.toEqual({ authenticated: false });

    const newCookie = sessionCookie(changed);
    const newSessionRequest = new Request(origin + "/api/auth/session", {
      headers: { cookie: newCookie }
    });
    const newSession = await handleAuthRoutes(newSessionRequest, env, new URL(newSessionRequest.url));
    await expect(newSession.json()).resolves.toEqual({ authenticated: true, email: "owner@example.com" });
  });
});

describe("EPLER authentication request-body safeguards", () => {
  it("rejects malformed JSON without attempting sign-in database queries", async () => {
    const env = { MEDIA_DB: {} as D1Database } as Env;
    const request = new Request("https://epler.example/api/auth/login", {
      method: "POST",
      headers: { origin: "https://epler.example", "content-type": "application/json" },
      body: "{not-json"
    });
    const response = await handleAuthRoutes(request, env, new URL(request.url));
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ error: "Enter your email and password." });
  });

  it("rejects oversized chunked JSON bodies before any database query", async () => {
    const env = { MEDIA_DB: {} as D1Database } as Env;
    const body = JSON.stringify({ email: "owner@example.com", password: "x".repeat(5000) });
    const request = new Request("https://epler.example/api/auth/login", {
      method: "POST",
      headers: { origin: "https://epler.example", "content-type": "application/json" },
      body
    });
    const response = await handleAuthRoutes(request, env, new URL(request.url));
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ error: "Enter your email and password." });
  });
});


describe("EPLER authentication edge validation", () => {
  it("rejects invalid bootstrap email and password without creating an owner session", async () => {
    const { db, state } = createAuthTestDatabase();
    const env = { MEDIA_DB: db, BOOTSTRAP_SETUP_KEY: "k".repeat(48) } as Env;
    for (const credentials of [
      { email: "not-an-email", password: "correct-horse-battery" },
      { email: "owner@example.com", password: "too-short" }
    ]) {
      const request = new Request("https://epler.example/api/auth/bootstrap", {
        method: "POST",
        headers: {
          origin: "https://epler.example",
          "x-epler-setup-key": "k".repeat(48),
          "content-type": "application/json"
        },
        body: JSON.stringify(credentials)
      });
      const response = await handleAuthRoutes(request, env, new URL(request.url));
      expect(response.status).toBe(400);
    }
    expect(state.user).toBeNull();
    expect(state.sessions).toHaveLength(0);
  });

  it("rejects an oversized declared body before recording a sign-in attempt", async () => {
    const { db, state } = createAuthTestDatabase();
    const env = { MEDIA_DB: db } as Env;
    const request = new Request("https://epler.example/api/auth/login", {
      method: "POST",
      headers: {
        origin: "https://epler.example",
        "content-type": "application/json",
        "content-length": "4097"
      },
      body: JSON.stringify({ email: "owner@example.com", password: "correct-horse-battery" })
    });
    const response = await handleAuthRoutes(request, env, new URL(request.url));
    expect(response.status).toBe(400);
    expect(state.loginAttempts.size).toBe(0);
  });

  it("returns method-not-allowed for GET on a mutation route", async () => {
    const env = { MEDIA_DB: { prepare() { throw new Error("GET must not access storage"); } } } as unknown as Env;
    const request = new Request("https://epler.example/api/auth/login", { method: "GET" });
    const response = await handleAuthRoutes(request, env, new URL(request.url));
    expect(response.status).toBe(405);
  });

  it("does not change the password or revoke sessions after an incorrect current password", async () => {
    const { db, state } = createAuthTestDatabase();
    const env = { MEDIA_DB: db, BOOTSTRAP_SETUP_KEY: "b".repeat(48) } as Env;
    const origin = "https://epler.example";
    const bootstrapRequest = new Request(origin + "/api/auth/bootstrap", {
      method: "POST",
      headers: { origin, "x-epler-setup-key": "b".repeat(48), "content-type": "application/json" },
      body: JSON.stringify({ email: "owner@example.com", password: "correct-horse-battery" })
    });
    const bootstrap = await handleAuthRoutes(bootstrapRequest, env, new URL(bootstrapRequest.url));
    expect(bootstrap.status).toBe(201);
    const originalHash = state.user!.password_hash;
    const cookie = sessionCookie(bootstrap);
    const changeRequest = new Request(origin + "/api/auth/password", {
      method: "POST",
      headers: { origin, cookie, "content-type": "application/json" },
      body: JSON.stringify({ currentPassword: "incorrect-current-password", newPassword: "new-correct-horse-battery" })
    });
    const changed = await handleAuthRoutes(changeRequest, env, new URL(changeRequest.url));
    expect(changed.status).toBe(401);
    expect(state.user!.password_hash).toBe(originalHash);
    expect(state.sessions).toHaveLength(1);
  });
});


describe("EPLER password-change throttling", () => {
  it("blocks password verification when either the IP or owner counter reaches eight attempts", async () => {
    const statements: string[] = [];
    const db = {
      prepare(sql: string) {
        statements.push(sql);
        return {
          bind() {
            if (sql.startsWith("SELECT s.owner_id FROM auth_sessions")) {
              return { first: async () => ({ owner_id: "owner-1" }) };
            }
            if (sql.startsWith("DELETE FROM auth_login_limits")) {
              return { run: async () => ({ success: true }) };
            }
            if (sql.startsWith("INSERT INTO auth_login_limits")) {
              return { first: async () => ({ failures: 8 }) };
            }
            throw new Error("Unexpected SQL in password-change throttle test: " + sql);
          }
        };
      }
    } as unknown as D1Database;
    const env = { MEDIA_DB: db } as Env;
    const request = new Request("https://epler.example/api/auth/password", {
      method: "POST",
      headers: {
        origin: "https://epler.example",
        cookie: "__Host-epler_session=valid-session-token",
        "content-type": "application/json",
        "cf-connecting-ip": "192.0.2.25"
      },
      body: JSON.stringify({ currentPassword: "incorrect-current-password", newPassword: "new-correct-horse-battery" })
    });

    const response = await handleAuthRoutes(request, env, new URL(request.url));
    expect(response.status).toBe(429);
    await expect(response.json()).resolves.toEqual({
      error: "Too many password-change attempts. Wait 15 minutes and try again."
    });
    expect(statements.filter(sql => sql.startsWith("INSERT INTO auth_login_limits"))).toHaveLength(2);
    expect(statements.some(sql => sql.startsWith("SELECT password_hash FROM auth_users"))).toBe(false);
  });
});


describe("EPLER session token format validation", () => {
  it("rejects malformed session cookie values before querying the database", async () => {
    const env = {
      MEDIA_DB: {
        prepare() {
          throw new Error("Malformed session tokens must be rejected before database access.");
        }
      }
    } as unknown as Env;
    const malformedTokens = [
      "short",
      "x".repeat(42),
      "x".repeat(44),
      "x".repeat(42) + "!",
      "x".repeat(42) + "=",
      "x".repeat(42) + " "
    ];

    for (const token of malformedTokens) {
      const request = new Request("https://epler.example/api/private", {
        method: "POST",
        headers: {
          origin: "https://epler.example",
          cookie: "__Host-epler_session=" + token
        }
      });
      const result = await requireSessionOwner(request, env);
      expect(result).toBeInstanceOf(Response);
      if (result instanceof Response) {
        expect(result.status).toBe(401);
        await expect(result.json()).resolves.toEqual({
          error: "Sign in to EPLER AI first."
        });
      }
    }
  });
});
