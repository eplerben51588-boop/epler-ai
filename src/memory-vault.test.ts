import { describe, expect, it } from "vitest";
import worker from "./index";
import type { Env } from "./types";

async function hash(token: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)));
  let raw = "";
  for (const byte of bytes) raw += String.fromCharCode(byte);
  return btoa(raw).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

describe("Memory Vault storage limits", () => {
  it("enforces the 100-item owner limit atomically at insert time", async () => {
    const token = "memory-limit-session-token";
    const calls: Array<{ sql: string; values: unknown[] }> = [];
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
              run: async () => {
                calls.push({ sql, values });
                return { meta: { changes: 0 } };
              }
            };
          }
        };
      }
    } as unknown as D1Database;
    const response = await worker.fetch(new Request("https://epler.example/api/memory", {
      method: "POST",
      headers: {
        origin: "https://epler.example",
        cookie: "__Host-epler_session=" + token,
        "content-type": "application/json"
      },
      body: JSON.stringify({ category: "note", title: "Test", content: "Memory cap test" })
    }), { MEDIA_DB: db } as Env);
    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({ error: "Memory limit reached. Export or delete an item before adding another." });
    const insert = calls.find(call => call.sql.includes("INSERT INTO user_memory"));
    expect(insert).toBeDefined();
    expect(insert?.sql).toContain("SELECT COUNT(*) FROM user_memory WHERE owner_id = ?");
    expect(insert?.values[insert.values.length - 1]).toBe("owner-1");
    expect(calls.some(call => call.sql.includes("SELECT COUNT(*) AS total"))).toBe(false);
  });
});
