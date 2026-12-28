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

function mockDb(rows: Array<Record<string, unknown>>) {
  const calls: Array<{ sql: string; values: unknown[] }> = [];
  const db = {
    prepare(sql: string) {
      return {
        bind(...values: unknown[]) {
          return {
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
              return { results: [] };
            },
            run: async () => {
              calls.push({ sql, values });
              return { success: true, meta: { changes: 1 } };
            },
          };
        },
      };
    },
    batch: async (items: unknown[]) => {
      calls.push({ sql: "BATCH", values: items });
      return [];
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
    const a = "a".repeat(43);
    const b = "b".repeat(43);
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

  it.each(["approve", "deny", "revoke"] as const)(
    "cannot %s another owner's permission ID",
    async (action) => {
      const token = ("owner-a-action-session-" + action).padEnd(43, "x").slice(0, 43);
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
    const token = "m".repeat(43);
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

  it("rejects unauthenticated permission-list access", async () => {
    const { db } = mockDb([]);
    const response = await worker.fetch(
      req("/api/app-permissions"),
      { MEDIA_DB: db } as Env,
    );
    expect(response.status).toBe(401);
  });
});
