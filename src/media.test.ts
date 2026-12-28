import { describe, expect, it } from "vitest";
import { getMediaReadiness } from "./media";
import { validateImageEditInput } from "./media-generation";

function readyQuotaDb(): D1Database {
  return {
    prepare: () => ({ first: async () => null })
  } as unknown as D1Database;
}
describe("media provider readiness", () => {
  it("reports three provider adapters without claiming rendering is active", async () => {
    const readiness = await getMediaReadiness();
    expect(readiness.mode).toBe("provider-adapters-ready");
    expect(readiness.providerAdapterCount).toBe(3);
    expect(readiness.dailyImageLimit).toBe(2);
    expect(readiness.imageQuotaPeriod).toBe("UTC day");
    expect(readiness.imageQuotaSharedAcross).toEqual(["image-generation", "image-editing"]);
    expect(readiness.configuredProviderCount).toBe(0);
    expect(readiness.providers.map(p => p.id)).toEqual(["fal.ai", "Runway", "Replicate"]);
    expect(readiness.canGenerateImages).toBe(false);
    expect(readiness.canCreateLocalVideo).toBe(true);
    expect(readiness.canEnhanceLocalMedia).toBe(true);
    expect(readiness.canSubmitGeneration).toBe(false);
    expect(readiness.canRenderMedia).toBe(false);
  });
  it("reports configured providers without unlocking paid dispatch", async () => {
    const readiness = await getMediaReadiness({
      FAL_API_KEY: "fal-secret", FAL_VIDEO_MODEL: "fal-ai/model/video",
      RUNWAY_API_KEY: "runway-secret", REPLICATE_API_TOKEN: "replicate-secret", REPLICATE_VIDEO_MODEL: "owner/model"
    });
    expect(readiness.configuredProviderCount).toBe(3);
    expect(readiness.mode).toBe("providers-configured-awaiting-runtime");
    expect(readiness.canSubmitGeneration).toBe(false);
  });
});

it("reports image generation only when both owner gates and applied quota storage are present", async () => {
  const readiness = await getMediaReadiness({
    MEDIA_FREE_PLAN_CONFIRMED: "true",
    MEDIA_GENERATION_ENABLED: "true",
    MEDIA_DB: readyQuotaDb()
  });
  expect(readiness.canGenerateImages).toBe(true);
  expect(readiness.imageQuotaStorageReady).toBe(true);
  expect(readiness.dailyImageLimit).toBe(2);
  expect(readiness.imageQuotaSharedAcross).toContain("image-editing");
  expect(readiness.capabilities.find(item => item.kind === "image")?.available).toBe(true);
  expect(readiness.canRenderMedia).toBe(false);
});


describe("free AI image-edit input validation", () => {
  function jpeg(width: number, height: number): string {
    const bytes = Uint8Array.from([
      0xff,0xd8,0xff,0xc0,0x00,0x11,0x08,
      (height >> 8) & 0xff,height & 0xff,(width >> 8) & 0xff,width & 0xff,
      0x03,0x01,0x11,0x00,0x02,0x11,0x00,0x03,0x11,0x00
    ]);
    return btoa(String.fromCharCode(...bytes));
  }
  it("accepts a valid JPEG below the model's 512-pixel input boundary", () => {
    const parsed = validateImageEditInput({ prompt: "Restyle the background", imageBase64: jpeg(511, 510) });
    expect(parsed?.prompt).toBe("Restyle the background");
    expect(parsed?.imageBytes.length).toBeGreaterThan(0);
  });
  it("rejects images at or above the model's 512-pixel limit", () => {
    expect(validateImageEditInput({ prompt: "Edit", imageBase64: jpeg(512, 400) })).toBeNull();
    expect(validateImageEditInput({ prompt: "Edit", imageBase64: jpeg(400, 512) })).toBeNull();
  });
  it("rejects malformed base64, non-JPEG data, and invalid prompts", () => {
    expect(validateImageEditInput({ prompt: "Edit", imageBase64: "not-base64!" })).toBeNull();
    expect(validateImageEditInput({ prompt: "Edit", imageBase64: btoa("not a jpeg") })).toBeNull();
    expect(validateImageEditInput({ prompt: "", imageBase64: jpeg(100, 100) })).toBeNull();
  });
});


it("keeps image generation unavailable when the quota migration is missing", async () => {
  const readiness = await getMediaReadiness({
    MEDIA_FREE_PLAN_CONFIRMED: "true",
    MEDIA_GENERATION_ENABLED: "true",
    MEDIA_DB: {
      prepare: () => ({ first: async () => { throw new Error("no such table: media_usage_daily"); } })
    } as unknown as D1Database
  });
  expect(readiness.imageQuotaStorageReady).toBe(false);
  expect(readiness.canGenerateImages).toBe(false);
  expect(readiness.capabilities.find(item => item.kind === "image")?.available).toBe(false);
});

it("fails closed when quota schema inspection throws", async () => {
  const readiness = await getMediaReadiness({
    MEDIA_FREE_PLAN_CONFIRMED: "true",
    MEDIA_GENERATION_ENABLED: "true",
    MEDIA_DB: {
      prepare: () => ({ first: async () => { throw new Error("missing table"); } })
    } as unknown as D1Database
  });
  expect(readiness.imageQuotaStorageReady).toBe(false);
  expect(readiness.canGenerateImages).toBe(false);
});


it("fails closed when the quota table is missing required columns", async () => {
  const readiness = await getMediaReadiness({
    MEDIA_FREE_PLAN_CONFIRMED: "true",
    MEDIA_GENERATION_ENABLED: "true",
    MEDIA_DB: {
      prepare: () => ({ first: async () => { throw new Error("no such column: image_generations"); } })
    } as unknown as D1Database
  });
  expect(readiness.imageQuotaStorageReady).toBe(false);
  expect(readiness.canGenerateImages).toBe(false);
});
