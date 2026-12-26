import { describe, expect, it } from "vitest";
import { getMediaReadiness } from "./media";
describe("media provider readiness", () => {
  it("reports three provider adapters without claiming rendering is active", () => {
    const readiness = getMediaReadiness();
    expect(readiness.mode).toBe("provider-adapters-ready");
    expect(readiness.providerAdapterCount).toBe(3);
    expect(readiness.configuredProviderCount).toBe(0);
    expect(readiness.providers.map(p => p.id)).toEqual(["fal.ai", "Runway", "Replicate"]);
    expect(readiness.canGenerateImages).toBe(false);
    expect(readiness.canCreateLocalVideo).toBe(true);
    expect(readiness.canEnhanceLocalMedia).toBe(true);
    expect(readiness.canSubmitGeneration).toBe(false);
    expect(readiness.canRenderMedia).toBe(false);
  });
  it("reports configured providers without unlocking paid dispatch", () => {
    const readiness = getMediaReadiness({
      FAL_API_KEY: "fal-secret", FAL_VIDEO_MODEL: "fal-ai/model/video",
      RUNWAY_API_KEY: "runway-secret", REPLICATE_API_TOKEN: "replicate-secret", REPLICATE_VIDEO_MODEL: "owner/model"
    });
    expect(readiness.configuredProviderCount).toBe(3);
    expect(readiness.mode).toBe("providers-configured-awaiting-runtime");
    expect(readiness.canSubmitGeneration).toBe(false);
  });
});

it("reports image generation only when both owner gates and quota storage are present", () => {
  const readiness = getMediaReadiness({
    MEDIA_FREE_PLAN_CONFIRMED: "true",
    MEDIA_GENERATION_ENABLED: "true",
    MEDIA_DB: {} as D1Database
  });
  expect(readiness.canGenerateImages).toBe(true);
  expect(readiness.capabilities.find(item => item.kind === "image")?.available).toBe(true);
  expect(readiness.canRenderMedia).toBe(false);
});
