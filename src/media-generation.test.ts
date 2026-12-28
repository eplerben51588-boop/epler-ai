import { describe, expect, it, vi } from "vitest";
import { DAILY_IMAGE_LIMIT, FREE_IMAGE_MODEL, generateFreeImage, validateImageEditInput, validateImagePrompt } from "./media-generation";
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


function createQuotaDb(quotaResult: { image_generations: number } | null) {
  const first = vi.fn().mockResolvedValue(quotaResult);
  const run = vi.fn().mockResolvedValue({ success: true, meta: { changes: 1 } });
  const statement = { bind: vi.fn(), first, run };
  statement.bind.mockReturnValue(statement);
  const prepare = vi.fn().mockReturnValue(statement);
  return {
    db: { prepare } as unknown as D1Database,
    prepare,
    bind: statement.bind,
    first,
    run
  };
}

function smallJpegBase64(width = 100, height = 100): string {
  const bytes = Uint8Array.from([
    0xff,0xd8,0xff,0xc0,0x00,0x11,0x08,
    (height >> 8) & 0xff,height & 0xff,(width >> 8) & 0xff,width & 0xff,
    0x03,0x01,0x11,0x00,0x02,0x11,0x00,0x03,0x11,0x00
  ]);
  return btoa(String.fromCharCode(...bytes));
}

describe("daily image quota enforcement", () => {
  it("atomically claims one of the two daily slots before calling the free image model", async () => {
    const quota = createQuotaDb({ image_generations: 1 });
    const run = vi.fn().mockResolvedValue({ image: "aW1hZ2U=" });
    const env = {
      AI: { run },
      MEDIA_DB: quota.db,
      MEDIA_FREE_PLAN_CONFIRMED: "true",
      MEDIA_GENERATION_ENABLED: "true"
    } as unknown as Env;

    const result = await generateFreeImage(env, "owner-1", { prompt: "A studio product photo" });

    expect(result).toMatchObject({ ok: true, result: { remainingToday: 1 } });
    expect(quota.prepare).toHaveBeenCalledWith(expect.stringContaining("INSERT INTO media_usage_daily"));
    expect(quota.prepare.mock.calls[0][0]).toContain("WHERE image_generations < ?");
    expect(quota.bind).toHaveBeenCalledWith("owner-1", expect.any(String), DAILY_IMAGE_LIMIT);
    expect(run).toHaveBeenCalledOnce();
  });

  it("rejects a third daily operation without calling the image model", async () => {
    const quota = createQuotaDb(null);
    const run = vi.fn();
    const env = {
      AI: { run },
      MEDIA_DB: quota.db,
      MEDIA_FREE_PLAN_CONFIRMED: "true",
      MEDIA_GENERATION_ENABLED: "true"
    } as unknown as Env;

    const result = await generateFreeImage(env, "owner-1", { prompt: "A studio product photo" });

    expect(result).toMatchObject({ ok: false, status: 429 });
    expect(run).not.toHaveBeenCalled();
  });

  it("uses the same owner/day quota for image editing", async () => {
    const quota = createQuotaDb({ image_generations: 2 });
    const run = vi.fn().mockResolvedValue({ image: "aW1hZ2U=" });
    const env = {
      AI: { run },
      MEDIA_DB: quota.db,
      MEDIA_FREE_PLAN_CONFIRMED: "true",
      MEDIA_GENERATION_ENABLED: "true"
    } as unknown as Env;

    const { editFreeImage } = await import("./media-generation");
    const result = await editFreeImage(env, "owner-1", {
      prompt: "Restyle the background",
      imageBase64: smallJpegBase64()
    });

    expect(result).toMatchObject({ ok: true, result: { remainingToday: 0 } });
    expect(quota.prepare).toHaveBeenCalledWith(expect.stringContaining("INSERT INTO media_usage_daily"));
    expect(quota.bind).toHaveBeenCalledWith("owner-1", expect.any(String), DAILY_IMAGE_LIMIT);
    expect(run).toHaveBeenCalledOnce();
  });
});


describe("image quota recovery", () => {
  it("releases the reserved daily slot when image inference throws", async () => {
    const quota = createQuotaDb({ image_generations: 1 });
    const run = vi.fn().mockRejectedValue(new Error("free allocation unavailable"));
    const env = {
      AI: { run },
      MEDIA_DB: quota.db,
      MEDIA_FREE_PLAN_CONFIRMED: "true",
      MEDIA_GENERATION_ENABLED: "true"
    } as unknown as Env;

    const result = await generateFreeImage(env, "owner-1", { prompt: "A studio product photo" });

    expect(result).toMatchObject({ ok: false, status: 502 });
    expect(run).toHaveBeenCalledOnce();
    expect(quota.prepare).toHaveBeenCalledWith(expect.stringContaining("UPDATE media_usage_daily"));
    expect(quota.run).toHaveBeenCalledOnce();
  });

  it("releases the reserved daily slot when the model response is invalid", async () => {
    const quota = createQuotaDb({ image_generations: 1 });
    const run = vi.fn().mockResolvedValue({ image: "not valid base64!" });
    const env = {
      AI: { run },
      MEDIA_DB: quota.db,
      MEDIA_FREE_PLAN_CONFIRMED: "true",
      MEDIA_GENERATION_ENABLED: "true"
    } as unknown as Env;

    const result = await generateFreeImage(env, "owner-1", { prompt: "A studio product photo" });

    expect(result).toMatchObject({ ok: false, status: 502 });
    expect(quota.prepare).toHaveBeenCalledWith(expect.stringContaining("UPDATE media_usage_daily"));
    expect(quota.run).toHaveBeenCalledOnce();
  });

  it("releases the shared daily slot when image editing fails", async () => {
    const quota = createQuotaDb({ image_generations: 1 });
    const run = vi.fn().mockRejectedValue(new Error("free allocation unavailable"));
    const env = {
      AI: { run },
      MEDIA_DB: quota.db,
      MEDIA_FREE_PLAN_CONFIRMED: "true",
      MEDIA_GENERATION_ENABLED: "true"
    } as unknown as Env;

    const { editFreeImage } = await import("./media-generation");
    const result = await editFreeImage(env, "owner-1", {
      prompt: "Restyle the background",
      imageBase64: smallJpegBase64()
    });

    expect(result).toMatchObject({ ok: false, status: 502 });
    expect(quota.prepare).toHaveBeenCalledWith(expect.stringContaining("UPDATE media_usage_daily"));
    expect(quota.run).toHaveBeenCalledOnce();
  });
});


describe("image edit input validation", () => {
  it("accepts only small JPEG inputs with valid prompts", () => {
    expect(validateImageEditInput({
      prompt: "  improve lighting  ",
      imageBase64: smallJpegBase64()
    })).toMatchObject({ prompt: "improve lighting" });
  });

  it("rejects malformed base64, non-JPEG input, and oversized dimensions", () => {
    expect(validateImageEditInput({ prompt: "edit", imageBase64: "not-base64!" })).toBeNull();
    expect(validateImageEditInput({
      prompt: "edit",
      imageBase64: btoa("not a jpeg image")
    })).toBeNull();
    expect(validateImageEditInput({
      prompt: "edit",
      imageBase64: smallJpegBase64(512, 100)
    })).toBeNull();
    expect(validateImageEditInput({
      prompt: "edit",
      imageBase64: smallJpegBase64(100, 512)
    })).toBeNull();
  });

  it("rejects an empty prompt even when the JPEG is valid", () => {
    expect(validateImageEditInput({
      prompt: "  ",
      imageBase64: smallJpegBase64()
    })).toBeNull();
  });
});

describe("image edit quota recovery for invalid model output", () => {
  it("releases the shared daily slot when edit inference returns an invalid image", async () => {
    const quota = createQuotaDb({ image_generations: 1 });
    const run = vi.fn().mockResolvedValue({ image: "invalid image data!" });
    const env = {
      AI: { run },
      MEDIA_DB: quota.db,
      MEDIA_FREE_PLAN_CONFIRMED: "true",
      MEDIA_GENERATION_ENABLED: "true"
    } as unknown as Env;

    const { editFreeImage } = await import("./media-generation");
    const result = await editFreeImage(env, "owner-1", {
      prompt: "Restyle the background",
      imageBase64: smallJpegBase64()
    });

    expect(result).toMatchObject({ ok: false, status: 502 });
    expect(quota.prepare).toHaveBeenCalledWith(expect.stringContaining("UPDATE media_usage_daily"));
    expect(quota.run).toHaveBeenCalledOnce();
  });
});
