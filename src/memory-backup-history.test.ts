import { describe, expect, it } from "vitest";
import worker from "./index";
import type { Env } from "./types";

async function sessionHash(token: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)));
  let raw = "";
  for (const byte of bytes) raw += String.fromCharCode(byte);
  return btoa(raw).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function memoryDb(options: { revisions?: unknown[] } = {}) {
  const calls: Array<{ sql: string; values: unknown[] }> = [];
  const token = "memory-history-session";
  const db = {
    prepare(sql: string) {
      return {
        bind(...values: unknown[]) {
          return {
            first: async () => {
              calls.push({ sql, values });
              if (sql.includes("FROM auth_sessions s JOIN auth_users")) return { owner_id: "owner-1" };
              return null;
            },
            all: async () => {
              calls.push({ sql, values });
              if (sql.includes("FROM user_memory_revisions")) return { results: options.revisions || [] };
              if (sql.includes("FROM user_memory WHERE owner_id")) return { results: [] };
              return { results: [] };
            },
            run: async () => {
              calls.push({ sql, values });
              return { meta: { changes: 1 } };
            }
          };
        }
      };
    },
    batch: async (statements: unknown[]) => {
      calls.push({ sql: "BATCH", values: statements });
      return [{ meta: { changes: 1 } }, { meta: { changes: 1 } }];
    }
  } as unknown as D1Database;
  return { db, calls, token };
}

async function request(path: string, method: string, token: string, body?: unknown) {
  return worker.fetch(new Request("https://epler.example" + path, {
    method,
    headers: {
      origin: "https://epler.example",
      cookie: "__Host-epler_session=" + token,
      ...(body === undefined ? {} : { "content-type": "application/json" })
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  }), { MEDIA_DB: null } as Env);
}

describe("Memory Vault backup and history safeguards", () => {
  it("rejects unsupported backup schemas before any memory write", async () => {
    const fixture = memoryDb();
    const response = await worker.fetch(new Request("https://epler.example/api/memory/import", {
      method: "POST",
      headers: { origin: "https://epler.example", cookie: "__Host-epler_session=" + fixture.token, "content-type": "application/json" },
      body: JSON.stringify({ schema: "other-app", version: 99, memories: [{ category: "note", title: "x", content: "y" }] })
    }), { MEDIA_DB: fixture.db } as Env);
    expect(response.status).toBe(400);
    expect(fixture.calls.some(call => call.sql.includes("INSERT INTO user_memory"))).toBe(false);
  });

  it("rejects malformed backup records without writing partial imports", async () => {
    const fixture = memoryDb();
    const response = await worker.fetch(new Request("https://epler.example/api/memory/import", {
      method: "POST",
      headers: { origin: "https://epler.example", cookie: "__Host-epler_session=" + fixture.token, "content-type": "application/json" },
      body: JSON.stringify({ schema: "epler-ai.memory-vault", version: 1, memories: [
        { category: "note", title: "Valid", content: "Valid content" },
        { category: "admin", title: "Invalid", content: "Must reject all" }
      ] })
    }), { MEDIA_DB: fixture.db } as Env);
    expect(response.status).toBe(400);
    expect(fixture.calls.some(call => call.sql.includes("INSERT INTO user_memory"))).toBe(false);
  });

  it("lists revisions with both memory ID and authenticated owner in the query", async () => {
    const fixture = memoryDb({ revisions: [{ revision_id: "revision-1", event: "updated", category: "note", title: "Earlier", content: "Old text", created_at: "2026-12-01T00:00:00.000Z" }] });
    const response = await worker.fetch(new Request("https://epler.example/api/memory/11111111-1111-4111-8111-111111111111/history", {
      method: "GET",
      headers: { origin: "https://epler.example", cookie: "__Host-epler_session=" + fixture.token }
    }), { MEDIA_DB: fixture.db } as Env);
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ revisions: [{ revision_id: "revision-1", title: "Earlier" }] });
    const query = fixture.calls.find(call => call.sql.includes("FROM user_memory_revisions"));
    expect(query?.sql).toContain("WHERE memory_id = ? AND owner_id = ?");
    expect(query?.values).toEqual(["11111111-1111-4111-8111-111111111111", "owner-1"]);
  });

  it("rejects unbounded retention settings", async () => {
    const fixture = memoryDb();
    const response = await worker.fetch(new Request("https://epler.example/api/memory/settings", {
      method: "PUT",
      headers: { origin: "https://epler.example", cookie: "__Host-epler_session=" + fixture.token, "content-type": "application/json" },
      body: JSON.stringify({ revisionLimit: 10000, retentionDays: -1 })
    }), { MEDIA_DB: fixture.db } as Env);
    expect(response.status).toBe(400);
    expect(fixture.calls.some(call => call.sql.includes("INSERT INTO user_memory_settings"))).toBe(false);
  });
});
