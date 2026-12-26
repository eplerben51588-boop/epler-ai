import { describe, expect, it } from "vitest";
import { DAILY_IMAGE_GENERATION_LIMIT, FREE_IMAGE_MODEL_ID, MAX_IMAGE_PROMPT_CHARS, reserveDailyImageGeneration, utcQuotaDate, validateImagePrompt } from "./media-image";

describe("free image generation guardrails", () => {
  it("pins the reviewed Cloudflare-hosted image model", () => {
    expect(FREE_IMAGE_MODEL_ID).toBe("@cf/black-forest-labs/flux-1-schnell");
  });
  it("accepts a bounded non-empty prompt", () => {
    expect(validateImagePrompt("  cinematic orange cat  ")).toEqual({ ok: true, prompt: "cinematic orange cat" });
  });
  it("rejects empty, non-string, and oversized prompts", () => {
    expect(validateImagePrompt("  ").ok).toBe(false);
    expect(validateImagePrompt(null).ok).toBe(false);
    expect(validateImagePrompt("x".repeat(MAX_IMAGE_PROMPT_CHARS + 1)).ok).toBe(false);
  });
  it("uses a strict five-attempt per-owner daily cap", () => {
    expect(DAILY_IMAGE_GENERATION_LIMIT).toBe(5);
  });

  it("reserves quota with a conditional owner-and-day upsert", async () => {
    let statement = "";
    let bindings: unknown[] = [];
    const db = {
      prepare(sql: string) {
        statement = sql;
        return {
          bind(...values: unknown[]) {
            bindings = values;
            return { all: async () => ({ results: [{ request_count: 2 }] }) };
          }
        };
      }
    } as unknown as D1Database;
    const result = await reserveDailyImageGeneration(db, "owner-123", new Date("2026-12-27T12:00:00.000Z"));
    expect(result).toEqual({ allowed: true, used: 2, limit: 5 });
    expect(statement).toContain("WHERE request_count < ?");
    expect(bindings).toEqual(["owner-123", "2026-12-27", 5]);
  });

  it("fails closed when the daily quota is exhausted", async () => {
    const db = {
      prepare() {
        return { bind() { return { all: async () => ({ results: [] }) }; } };
      }
    } as unknown as D1Database;
    const result = await reserveDailyImageGeneration(db, "owner-123", new Date("2026-12-27T12:00:00.000Z"));
    expect(result.allowed).toBe(false);
    expect(result.used).toBe(5);
  });

  it("uses UTC quota dates consistently", () => {
    expect(utcQuotaDate(new Date("2026-12-27T23:59:59.000Z"))).toBe("2026-12-27");
    expect(utcQuotaDate(new Date("2026-12-28T00:00:00.000Z"))).toBe("2026-12-28");
  });
});
