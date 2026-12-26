import { describe, expect, it, vi } from "vitest";
import { DAILY_IMAGE_LIMIT, FREE_IMAGE_MODEL, generateFreeImage, validateImagePrompt } from "./media-generation";
import type { Env } from "./types";

describe("free-plan image generation guard", () => {
  it("uses a fixed Workers AI model and a conservative daily limit", () => {
    expect(FREE_IMAGE_MODEL).toBe("@cf/black-forest-labs/flux-1-schnell");
    expect(DAILY_IMAGE_LIMIT).toBe(2);
  });
  it("rejects empty, oversized, non-text, and control-character prompts", () => {
    expect(validateImagePrompt("  ")).toBeNull();
    expect(validateImagePrompt(4)).toBeNull();
    expect(validateImagePrompt("x".repeat(1201))).toBeNull();
    expect(validateImagePrompt("safe\u0000prompt")).toBeNull();
    expect(validateImagePrompt("  a clean product photo  ")).toBe("a clean product photo");
  });
  it("is disabled unless both free-plan confirmation and explicit enablement are present", async () => {
    const run = vi.fn();
    const env = { AI: { run }, MEDIA_FREE_PLAN_CONFIRMED: "false", MEDIA_GENERATION_ENABLED: "true" } as unknown as Env;
    const result = await generateFreeImage(env, "owner-1", { prompt: "A studio product photo" });
    expect(result).toMatchObject({ ok: false, status: 503 });
    expect(run).not.toHaveBeenCalled();
  });
  it("fails closed when quota storage is unavailable", async () => {
    const run = vi.fn();
    const env = { AI: { run }, MEDIA_FREE_PLAN_CONFIRMED: "true", MEDIA_GENERATION_ENABLED: "true" } as unknown as Env;
    const result = await generateFreeImage(env, "owner-1", { prompt: "A studio product photo" });
    expect(result).toMatchObject({ ok: false, status: 503 });
    expect(run).not.toHaveBeenCalled();
  });
});
