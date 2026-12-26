import { describe, expect, it } from "vitest";
import worker from "./index";
import type { Env } from "./types";

const owners = new Map<string, string>();

async function hash(token: string): Promise<string> {
  const bytes = new Uint8Array(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)),
  );
  let raw = "";
  for (const byte of bytes) raw += String.fromCharCode(byte);
  return btoa(raw)
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}

function mockDb(rows: Array<Record<string, unknown>>, auditRows: Array<Record<string, unknown>> = []) {
  const calls: Array<{ sql: string; values: unknown[] }> = [];
  const db = {
    prepare(sql: string) {
      return {
        bind(...values: unknown[]) {
          return {
            sql,
            values,
            first: async () => {
              calls.push({ sql, values });
              if (sql.includes("FROM auth_sessions s JOIN auth_users")) {
                return { owner_id: owners.get(String(values[0])) || null };
              }
              if (
                sql.includes("FROM app_permissions") &&
                sql.includes("permission_id = ? AND owner_id = ?")
              ) {
                return (
                  rows.find(
                    (row) =>
                      row.permission_id === values[0] &&
                      row.owner_id === values[1],
                  ) || null
                );
              }
              return null;
            },
            all: async () => {
              calls.push({ sql, values });
              if (sql.includes("FROM app_permission_audit")) {
                return { results: auditRows.filter(row => row.owner_id === values[0]) };
              }
              if (sql.includes("SELECT permission_id FROM app_permissions")) {
                return { results: [] };
              }
              if (
                sql.includes("SELECT permission_id, provider, account_id")
              ) {
                return {
                  results: rows.filter((row) => row.owner_id === values[0]),
                };
              }
              if (sql.includes("FROM user_memory") && sql.includes("WHERE owner_id = ?")) {
                return {
                  results: rows.filter((row) => row.owner_id === values[0]),
                };
              }
              return { results: [] };
            },
            run: async () => {
              calls.push({ sql, values });
              if (sql.startsWith("DELETE FROM user_memory WHERE memory_id = ? AND owner_id = ?")) {
                const owned = rows.some(row => row.memory_id === values[0] && row.owner_id === values[1]);
                return { success: true, meta: { changes: owned ? 1 : 0 } };
              }
              return { success: true, meta: { changes: 1 } };
            },
          };
        },
      };
    },
    batch: async (items: Array<{ sql: string; values: unknown[] }>) => {
      for (const item of items) calls.push({ sql: item.sql, values: item.values });
      return items.map(item => {
        let changes = 1;
        if (item.sql.startsWith("DELETE FROM user_memory WHERE memory_id = ? AND owner_id = ?")) {
          const owned = rows.some(row => row.memory_id === item.values[0] && row.owner_id === item.values[1]);
          changes = owned ? 1 : 0;
        }
        return { success: true, meta: { changes } };
      });
    },
  } as unknown as D1Database;

  return { db, calls };
}

function req(path: string, token?: string, method = "GET", body?: unknown) {
  return new Request("https://epler.example" + path, {
    method,
    headers: {
      origin: "https://epler.example",
      ...(token ? { cookie: "__Host-epler_session=" + token } : {}),
      ...(["POST", "PUT"].includes(method) ? { "content-type": "application/json" } : {}),
    },
    ...(["POST", "PUT"].includes(method) ? { body: JSON.stringify(body ?? {}) } : {}),
  });
}

describe("authenticated Worker owner isolation", () => {
  it("lists only the current owner's permission records", async () => {
    const a = "owner-a-session";
    const b = "owner-b-session";
    owners.set(await hash(a), "owner-a");
    owners.set(await hash(b), "owner-b");
    const { db, calls } = mockDb([
      {
        permission_id: "grant-a",
        owner_id: "owner-a",
        provider: "gmail",
        account_id: "a@test.invalid",
        data_categories_json: '["profile"]',
        purpose: "a",
        requested_duration_minutes: 5,
        status: "denied",
        created_at: "2026-01-01",
      },
      {
        permission_id: "grant-b",
        owner_id: "owner-b",
        provider: "gmail",
        account_id: "b@test.invalid",
        data_categories_json: '["profile"]',
        purpose: "b",
        requested_duration_minutes: 5,
        status: "approved",
        created_at: "2026-01-01",
      },
    ]);

    const response = await worker.fetch(
      req("/api/app-permissions", a),
      { MEDIA_DB: db } as Env,
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      permissions: Array<{ permissionId: string; accountId: string }>;
    };
    expect(body.permissions.map((item) => item.permissionId)).toEqual([
      "grant-a",
    ]);
    expect(body.permissions.some((item) => item.accountId === "b@test.invalid")).toBe(
      false,
    );
    expect(
      calls.some(
        (call) =>
          call.sql.includes("WHERE owner_id = ?") &&
          call.values[0] === "owner-a",
      ),
    ).toBe(true);
  });

  it("lists only the current owner's permission audit events", async () => {
    const token = "owner-a-audit-session";
    owners.set(await hash(token), "owner-a");
    const { db, calls } = mockDb([], [
      { audit_id: "audit-a", permission_id: "grant-a", owner_id: "owner-a", event: "approved", occurred_at: "2026-12-26T10:00:00.000Z", provider: "gmail", account_id: "a@test.invalid" },
      { audit_id: "audit-b", permission_id: "grant-b", owner_id: "owner-b", event: "revoked", occurred_at: "2026-12-26T11:00:00.000Z", provider: "gmail", account_id: "b@test.invalid" }
    ]);
    const response = await worker.fetch(req("/api/app-permissions", token), { MEDIA_DB: db } as Env);
    expect(response.status).toBe(200);
    const body = await response.json() as { audit: Array<{ auditId: string; accountId: string }> };
    expect(body.audit.map(event => event.auditId)).toEqual(["audit-a"]);
    expect(body.audit.some(event => event.accountId === "b@test.invalid")).toBe(false);
    expect(calls.some(call => call.sql.includes("FROM app_permission_audit") &&
      call.sql.includes("WHERE a.owner_id = ?") && call.values[0] === "owner-a")).toBe(true);
  });

  it.each(["approve", "deny", "revoke"] as const)(
    "cannot %s another owner's permission ID",
    async (action) => {
      const token = "owner-a-action-session-" + action;
      owners.set(await hash(token), "owner-a");
      const permissionId = "11111111-1111-4111-8111-111111111111";
      const { db, calls } = mockDb([{
        permission_id: permissionId,
        owner_id: "owner-b",
        status: action === "approve" ? "pending" : "approved",
        requested_duration_minutes: 5,
      }]);
      const response = await worker.fetch(
        req("/api/app-permissions/" + permissionId + "/" + action, token, "POST"),
        { MEDIA_DB: db } as Env,
      );
      expect(response.status).toBe(404);
      expect(calls.some((call) => call.sql.includes("permission_id = ? AND owner_id = ?") && call.values[1] === "owner-a")).toBe(true);
      expect(calls.some((call) => call.sql.startsWith("UPDATE app_permissions"))).toBe(false);
      expect(calls.some((call) => call.sql.startsWith("UPDATE app_permission_tasks"))).toBe(false);
    },
  );


  it("allows owner-scoped Memory Vault edits through PUT", async () => {
    const token = "owner-a-memory-session";
    const memoryId = "22222222-2222-4222-8222-222222222222";
    owners.set(await hash(token), "owner-a");
    const { db, calls } = mockDb([]);
    const response = await worker.fetch(
      req(`/api/memory/${memoryId}`, token, "PUT", {
        category: "note",
        title: "Updated note",
        content: "Updated content",
      }),
      { MEDIA_DB: db } as Env,
    );
    expect(response.status).toBe(200);
    expect(
      calls.some(
        (call) =>
          call.sql.includes("UPDATE user_memory") &&
          call.sql.includes("WHERE memory_id = ? AND owner_id = ?") &&
          call.values[4] === memoryId &&
          call.values[5] === "owner-a",
      ),
    ).toBe(true);
  });

  it("lists only the current owner's saved memories", async () => {
    const token = "owner-a-memory-list-session";
    owners.set(await hash(token), "owner-a");
    const { db, calls } = mockDb([
      { memory_id: "memory-a", owner_id: "owner-a", category: "note", title: "A", content: "Private A" },
      { memory_id: "memory-b", owner_id: "owner-b", category: "note", title: "B", content: "Private B" }
    ]);

    const response = await worker.fetch(req("/api/memory", token), { MEDIA_DB: db } as Env);
    expect(response.status).toBe(200);
    const body = await response.json() as { memories: Array<{ memory_id: string; content: string }> };
    expect(body.memories.map(memory => memory.memory_id)).toEqual(["memory-a"]);
    expect(body.memories.some(memory => memory.content === "Private B")).toBe(false);
    expect(calls.some(call => call.sql.includes("FROM user_memory") &&
      call.sql.includes("WHERE owner_id = ?") && call.values[0] === "owner-a")).toBe(true);
  });

  it("cannot delete another owner's saved memory", async () => {
    const token = "owner-a-memory-delete-session";
    const memoryId = "33333333-3333-4333-8333-333333333333";
    owners.set(await hash(token), "owner-a");
    const { db, calls } = mockDb([
      { memory_id: memoryId, owner_id: "owner-b", category: "note", title: "B", content: "Private B" }
    ]);

    const response = await worker.fetch(req("/api/memory/" + memoryId, token, "DELETE"), { MEDIA_DB: db } as Env);
    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({ error: "Memory item not found." });
    expect(calls.some(call => call.sql.startsWith("DELETE FROM user_memory") &&
      call.sql.includes("WHERE memory_id = ? AND owner_id = ?") &&
      call.values[0] === memoryId && call.values[1] === "owner-a")).toBe(true);
  });

  it("rejects unauthenticated permission-list access", async () => {
    const { db } = mockDb([]);
    const response = await worker.fetch(
      req("/api/app-permissions"),
      { MEDIA_DB: db } as Env,
    );
    expect(response.status).toBe(401);
  });
});
