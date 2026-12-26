import { describe, expect, it } from "vitest";
import { FREE_IMAGE_MODEL_ID, MAX_IMAGE_PROMPT_CHARS, validateImagePrompt } from "./media-image";

describe("image generation validation", () => {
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
});
