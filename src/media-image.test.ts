import { describe, expect, it } from "vitest";
import { DAILY_IMAGE_GENERATION_LIMIT, FREE_IMAGE_MODEL_ID, MAX_IMAGE_PROMPT_CHARS, utcQuotaDate, validateImagePrompt } from "./media-image";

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
  it("uses UTC quota dates consistently", () => {
    expect(utcQuotaDate(new Date("2026-12-27T23:59:59.000Z"))).toBe("2026-12-27");
    expect(utcQuotaDate(new Date("2026-12-28T00:00:00.000Z"))).toBe("2026-12-28");
  });
});
