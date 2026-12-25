import { describe, expect, it } from "vitest";
import { getMediaReadiness } from "./media";
describe("media provider readiness", () => {
  it("reports fal adapter without claiming rendering is active", () => {
    const readiness = getMediaReadiness();
    expect(readiness.mode).toBe("provider-adapter-ready");
    expect(readiness.provider).toBe("fal.ai");
    expect(readiness.providerAdapterImplemented).toBe(true);
    expect(readiness.providerCredentialsConfigured).toBe(false);
    expect(readiness.canSubmitGeneration).toBe(false);
    expect(readiness.canRenderMedia).toBe(false);
  });
  it("does not unlock paid dispatch merely because credentials are configured", () => {
    const readiness = getMediaReadiness({ FAL_API_KEY: "secret", FAL_VIDEO_MODEL: "fal-ai/model/video" });
    expect(readiness.providerCredentialsConfigured).toBe(true);
    expect(readiness.mode).toBe("provider-configured-awaiting-runtime");
    expect(readiness.canSubmitGeneration).toBe(false);
  });
});
