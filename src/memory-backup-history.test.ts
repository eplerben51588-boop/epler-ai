import { describe, expect, it } from "vitest";
import worker from "./index";
import type { Env } from "./types";

function memoryDb(options: {
  revisions?: unknown[];
  revision?: { category: string; title: string; content: string } | null;
  current?: { category: string; title: string; content: string } | null;
  existing?: Array<Record<string, unknown>>;
  insertChanges?: number;
  ownerId?: string;
} = {}) {
  const calls: Array<{ sql: string; values: unknown[] }> = [];
  const token = "memory-history-session";
  const ownerId = options.ownerId || "owner-1";
  const db = {
    prepare(sql: string) {
      return {
        bind(...values: unknown[]) {
          return {
            first: async () => {
              calls.push({ sql, values });
              if (sql.includes("FROM auth_sessions s JOIN auth_users")) return { owner_id: ownerId };
              if (sql.includes("FROM user_memory_revisions")) return options.revision ?? null;
              if (sql.includes("FROM user_memory WHERE memory_id")) return options.current ?? null;
              if (sql.includes("COUNT(*) AS total")) return { total: 100 };
              return null;
            },
            all: async () => {
              calls.push({ sql, values });
              if (sql.includes("FROM user_memory_revisions")) return { results: options.revisions || [] };
              if (sql.includes("FROM user_memory WHERE owner_id")) return { results: options.existing || [] };
              return { results: [] };
            },
            run: async () => {
              calls.push({ sql, values });
              return { meta: { changes: sql.includes("INSERT INTO user_memory") ? (options.insertChanges ?? 1) : 1 } };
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
  return { db, calls, token, ownerId };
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
  it("imports only normalized fields, ignores supplied IDs and owner IDs, and skips duplicate records", async () => {
    const fixture = memoryDb();
    const response = await worker.fetch(new Request("https://epler.example/api/memory/import", {
      method: "POST",
      headers: { origin: "https://epler.example", cookie: "__Host-epler_session=" + fixture.token, "content-type": "application/json" },
      body: JSON.stringify({ schema: "epler-ai.memory-vault", version: 1, memories: [
        { memory_id: "attacker-chosen-id", owner_id: "victim-owner", category: "note", title: "  My Note  ", content: "  Safe content  " },
        { memory_id: "another-id", owner_id: "victim-owner", category: "note", title: "my note", content: "Safe content" }
      ] })
    }), { MEDIA_DB: fixture.db } as Env);
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ imported: 1, skippedDuplicates: 1 });
    const insert = fixture.calls.find(call => call.sql.includes("INSERT INTO user_memory"));
    expect(insert?.values[0]).toBe(fixture.ownerId);
    const payload = JSON.parse(String(insert?.values[1]));
    expect(payload).toHaveLength(1);
    expect(payload[0].memory_id).not.toBe("attacker-chosen-id");
    expect(payload[0].owner_id).toBeUndefined();
    expect(payload[0].title).toBe("My Note");
    expect(insert?.values[2]).toBe(fixture.ownerId);
  });

  it("rejects an import that would exceed the owner cap without attempting a write", async () => {
    const existing = Array.from({ length: 99 }, (_, i) => ({ category: "note", title: "Existing " + i, content: "Content " + i }));
    const fixture = memoryDb({ existing });
    const response = await worker.fetch(new Request("https://epler.example/api/memory/import", {
      method: "POST",
      headers: { origin: "https://epler.example", cookie: "__Host-epler_session=" + fixture.token, "content-type": "application/json" },
      body: JSON.stringify({ memories: [
        { category: "note", title: "New A", content: "A" },
        { category: "note", title: "New B", content: "B" }
      ] })
    }), { MEDIA_DB: fixture.db } as Env);
    expect(response.status).toBe(409);
    expect(fixture.calls.some(call => call.sql.includes("INSERT INTO user_memory"))).toBe(false);
  });

  it("rejects oversized backup bodies before parsing or querying memory rows", async () => {
    const fixture = memoryDb();
    const response = await worker.fetch(new Request("https://epler.example/api/memory/import", {
      method: "POST",
      headers: { origin: "https://epler.example", cookie: "__Host-epler_session=" + fixture.token, "content-type": "application/json", "content-length": "524289" },
      body: "{}"
    }), { MEDIA_DB: fixture.db } as Env);
    expect(response.status).toBe(413);
    expect(fixture.calls.some(call => call.sql.includes("FROM user_memory WHERE owner_id"))).toBe(false);
  });

  it("does not reveal another owner's revision when attempting to restore it", async () => {
    const fixture = memoryDb({ revision: null });
    const response = await worker.fetch(new Request("https://epler.example/api/memory/11111111-1111-4111-8111-111111111111/restore/22222222-2222-4222-8222-222222222222", {
      method: "POST",
      headers: { origin: "https://epler.example", cookie: "__Host-epler_session=" + fixture.token }
    }), { MEDIA_DB: fixture.db } as Env);
    expect(response.status).toBe(404);
    const lookup = fixture.calls.find(call => call.sql.includes("FROM user_memory_revisions"));
    expect(lookup?.sql).toContain("revision_id = ? AND memory_id = ? AND owner_id = ?");
    expect(lookup?.values).toEqual(["22222222-2222-4222-8222-222222222222", "11111111-1111-4111-8111-111111111111", fixture.ownerId]);
    expect(fixture.calls.some(call => call.sql.includes("INSERT INTO user_memory"))).toBe(false);
  });

  it("enforces the memory cap atomically when restoring a deleted version", async () => {
    const fixture = memoryDb({
      revision: { category: "note", title: "Restored", content: "Prior content" },
      current: null,
      insertChanges: 0
    });
    const response = await worker.fetch(new Request("https://epler.example/api/memory/11111111-1111-4111-8111-111111111111/restore/22222222-2222-4222-8222-222222222222", {
      method: "POST",
      headers: { origin: "https://epler.example", cookie: "__Host-epler_session=" + fixture.token }
    }), { MEDIA_DB: fixture.db } as Env);
    expect(response.status).toBe(409);
    const insert = fixture.calls.find(call => call.sql.includes("INSERT INTO user_memory"));
    expect(insert?.sql).toContain("WHERE (SELECT COUNT(*) FROM user_memory WHERE owner_id = ?) < 100");
    expect(insert?.values[insert.values.length - 1]).toBe(fixture.ownerId);
  });

  it("scopes deleted-memory recovery queries to the signed-in owner", async () => {
    const fixture = memoryDb();
    const response = await worker.fetch(new Request("https://epler.example/api/memory/recoverable", {
      method: "GET",
      headers: { origin: "https://epler.example", cookie: "__Host-epler_session=" + fixture.token }
    }), { MEDIA_DB: fixture.db } as Env);
    expect(response.status).toBe(200);
    const query = fixture.calls.find(call => call.sql.includes("FROM user_memory_revisions r"));
    expect(query?.sql).toContain("WHERE r.owner_id = ?");
    expect(query?.values).toEqual([fixture.ownerId]);
    expect(query?.sql).toContain("NOT EXISTS");
  });

  it("does not delete existing revisions immediately when a retention policy is changed", async () => {
    const fixture = memoryDb();
    const response = await worker.fetch(new Request("https://epler.example/api/memory/settings", {
      method: "PUT",
      headers: { origin: "https://epler.example", cookie: "__Host-epler_session=" + fixture.token, "content-type": "application/json" },
      body: JSON.stringify({ revisionLimit: 10, retentionDays: 90 })
    }), { MEDIA_DB: fixture.db } as Env);
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ saved: true, revisionLimit: 10, retentionDays: 90 });
    expect(fixture.calls.some(call => call.sql.includes("DELETE FROM user_memory_revisions"))).toBe(false);
    const save = fixture.calls.find(call => call.sql.includes("INSERT INTO user_memory_settings"));
    expect(save?.values[0]).toBe(fixture.ownerId);
  });

  it("requires an authenticated owner before exposing Memory Vault history", async () => {
    const response = await worker.fetch(new Request("https://epler.example/api/memory/recoverable", {
      method: "GET",
      headers: { origin: "https://epler.example" }
    }), { MEDIA_DB: memoryDb().db } as Env);
    expect(response.status).toBe(401);
  });

});
