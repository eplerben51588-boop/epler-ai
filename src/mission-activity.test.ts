import { describe, expect, it } from "vitest";
import worker from "./index";
import type { Env } from "./types";

function fixture(ownerId = "owner-a", missionOwner = ownerId) {
  const calls: Array<{ sql: string; values: unknown[] }> = [];
  const token = "mission-activity-session";
  const db = {
    async batch(statements: Array<{ run: () => Promise<unknown> }>) {
      const results: unknown[] = [];
      for (const statement of statements) results.push(await statement.run());
      return results;
    },
    prepare(sql: string) {
      return {
        bind(...values: unknown[]) {
          return {
            first: async () => {
              calls.push({ sql, values });
              if (sql.includes("FROM auth_sessions s JOIN auth_users")) return { owner_id: ownerId };
              if (sql.includes("SELECT mission_id, steps_json, status, approval_status FROM mission_tasks")) {
                return { mission_id: values[0], steps_json: '["Step one","Step two"]', status: "queued", approval_status: "approved" };
              }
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
            run: async () => {
              calls.push({ sql, values });
              return { meta: { changes: 1 } };
            }
          };
        }
      };
    }
  } as unknown as D1Database;
  return { db, calls, token };
}

function request(path: string, token?: string, method = "GET", body?: unknown) {
  return new Request("https://epler.example" + path, {
    method,
    headers: {
      origin: "https://epler.example",
      ...(token ? { cookie: "__Host-epler_session=" + token } : {}),
      ...(body === undefined ? {} : { "content-type": "application/json" })
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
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
    const response = await worker.fetch(request("/api/missions/11111111-1111-4111-8111-111111111111/events", f.token), {
      MEDIA_DB: f.db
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
  it("records a creation event for the authenticated owner", async () => {
    const f = fixture();
    const response = await worker.fetch(request("/api/missions", f.token, "POST", {
      goal: "Prepare a plan", steps: ["Research", "Review"]
    }), { MEDIA_DB: f.db } as Env);
    expect(response.status).toBe(201);
    const event = f.calls.find(call => call.sql.includes("INSERT INTO mission_events"));
    expect(event?.sql).toContain("'mission_created'");
    expect(event?.values[2]).toBe("owner-a");
    expect(event?.values[3]).toBe(JSON.stringify({ stepCount: 2 }));
  });

  it("records approval decisions without claiming execution", async () => {
    const f = fixture();
    const response = await worker.fetch(request("/api/missions/11111111-1111-4111-8111-111111111111/approval", f.token, "POST", {
      decision: "approved"
    }), { MEDIA_DB: f.db } as Env);
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ executionStarted: false, approvalStatus: "approved" });
    const event = f.calls.find(call => call.sql.includes("INSERT INTO mission_events"));
    expect(event?.values[2]).toBe("owner-a");
    expect(event?.values[3]).toBe("approved");
  });

  it("records manual progress and cancellation events", async () => {
    const progressFixture = fixture();
    const progressResponse = await worker.fetch(request("/api/missions/11111111-1111-4111-8111-111111111111/progress", progressFixture.token, "POST", {
      progress: [{ index: 0, state: "completed" }, { index: 1, state: "in_progress" }]
    }), { MEDIA_DB: progressFixture.db } as Env);
    expect(progressResponse.status).toBe(200);
    const progressEvent = progressFixture.calls.find(call => call.sql.includes("INSERT INTO mission_events"));
    expect(progressEvent?.values[2]).toBe("owner-a");
    expect(JSON.parse(String(progressEvent?.values[3]))).toMatchObject({ completed: 1, skipped: 0, total: 2 });

    const cancelFixture = fixture();
    const cancelResponse = await worker.fetch(request("/api/missions/11111111-1111-4111-8111-111111111111/cancel", cancelFixture.token, "POST"), {
      MEDIA_DB: cancelFixture.db
    } as Env);
    expect(cancelResponse.status).toBe(200);
    const cancelEvent = cancelFixture.calls.find(call => call.sql.includes("INSERT INTO mission_events"));
    expect(cancelEvent?.values[2]).toBe("owner-a");
    expect(cancelEvent?.sql).toContain("'cancelled'");
    expect(Date.parse(String(cancelEvent?.values[3]))).not.toBeNaN();
  });

});
