import { describe, expect, it } from "vitest";
import worker from "./index";
import type { Env } from "./types";

async function tokenHash(token: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)));
  let raw = "";
  for (const byte of bytes) raw += String.fromCharCode(byte);
  return btoa(raw).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function fixture(ownerId = "owner-a", missionOwner = ownerId) {
  const calls: Array<{ sql: string; values: unknown[] }> = [];
  const token = "mission-activity-session";
  const db = {
    prepare(sql: string) {
      return {
        bind(...values: unknown[]) {
          return {
            first: async () => {
              calls.push({ sql, values });
              if (sql.includes("FROM auth_sessions s JOIN auth_users")) return { owner_id: ownerId };
              if (sql.includes("FROM mission_tasks WHERE mission_id = ? AND owner_id = ?")) {
                return values[1] === missionOwner ? { mission_id: values[0] } : null;
              }
              return null;
            },
            all: async () => {
              calls.push({ sql, values });
              if (sql.includes("FROM mission_events")) return {
                results: values[1] === ownerId ? [
                  { event_id: "event-a", event_type: "approved", details_json: "{}", created_at: "2026-12-27T00:00:00.000Z" }
                ] : []
              };
              return { results: [] };
            },
            run: async () => ({ meta: { changes: 1 } })
          };
        }
      };
    }
  } as unknown as D1Database;
  return { db, calls, token };
}

function request(path: string, token?: string) {
  return new Request("https://epler.example" + path, {
    headers: { origin: "https://epler.example", ...(token ? { cookie: "__Host-epler_session=" + token } : {}) }
  });
}

describe("Mission Commander activity history", () => {
  it("requires an authenticated owner", async () => {
    const f = fixture();
    const response = await worker.fetch(request("/api/missions/11111111-1111-4111-8111-111111111111/events"), { MEDIA_DB: f.db } as Env);
    expect(response.status).toBe(401);
  });

  it("does not reveal whether another owner's mission has events", async () => {
    const f = fixture("owner-a", "owner-b");
    const token = await tokenHash(f.token);
    const response = await worker.fetch(request("/api/missions/11111111-1111-4111-8111-111111111111/events", f.token), {
      MEDIA_DB: f.db,
      // Test session lookup returns the authenticated owner without creating real credentials.
      AUTH_TEST_SESSION_HASH: token
    } as Env);
    expect(response.status).toBe(404);
    expect(f.calls.some(call => call.sql.includes("FROM mission_events"))).toBe(false);
  });

  it("returns only the authenticated owner's event records", async () => {
    const f = fixture();
    const response = await worker.fetch(request("/api/missions/11111111-1111-4111-8111-111111111111/events", f.token), { MEDIA_DB: f.db } as Env);
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      events: [{ eventId: "event-a", type: "approved", details: {} }]
    });
    expect(f.calls.some(call => call.sql.includes("FROM mission_events") &&
      call.sql.includes("WHERE mission_id = ? AND owner_id = ?") &&
      call.values[1] === "owner-a")).toBe(true);
  });
});
