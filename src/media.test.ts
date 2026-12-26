import { describe, expect, it } from "vitest";
import { getMediaReadiness } from "./media";
describe("media provider readiness", () => {
  it("reports three provider adapters without claiming rendering is active", () => {
    const readiness = getMediaReadiness();
    expect(readiness.mode).toBe("provider-adapters-ready");
    expect(readiness.providerAdapterCount).toBe(3);
    expect(readiness.configuredProviderCount).toBe(0);
    expect(readiness.providers.map(p => p.id)).toEqual(["fal.ai", "Runway", "Replicate"]);
    expect(readiness.canSubmitGeneration).toBe(false);
    expect(readiness.canRenderMedia).toBe(false);
    expect(readiness.canComposeVideoLocally).toBe(true);
    expect(readiness.capabilities.find(capability => capability.kind === "video")?.available).toBe(false);
  });
  it("keeps image generation locked unless the owner confirms no-charge configuration and enables it", () => {
    expect(getMediaReadiness().canGenerateImages).toBe(false);
    expect(getMediaReadiness({ MEDIA_IMAGE_GENERATION_ENABLED: "true" }).canGenerateImages).toBe(false);
    expect(getMediaReadiness({ MEDIA_FREE_PLAN_CONFIRMED: "true" }).canGenerateImages).toBe(false);
    const ready = getMediaReadiness({
      MEDIA_IMAGE_GENERATION_ENABLED: "true",
      MEDIA_FREE_PLAN_CONFIRMED: "true"
    });
    expect(ready.canGenerateImages).toBe(true);
    expect(ready.capabilities.find(capability => capability.kind === "image")?.available).toBe(true);
    expect(ready.canSubmitGeneration).toBe(false);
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
