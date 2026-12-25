import { describe, expect, it } from "vitest";
import { getMediaReadiness } from "./media";

describe("media provider readiness", () => {
  it("reports planning tools without claiming media rendering is available", () => {
    const readiness = getMediaReadiness();

    expect(readiness.mode).toBe("planning-only");
    expect(readiness.canCreateCampaignBriefs).toBe(true);
    expect(readiness.canCreateStoryboards).toBe(true);
    expect(readiness.canExportProjectFiles).toBe(true);
    expect(readiness.canRenderMedia).toBe(false);
  });

  it("marks image, video, and audio generation unavailable until configured", () => {
    const capabilities = getMediaReadiness().capabilities;

    expect(capabilities.map((item) => item.kind)).toEqual(["image", "video", "audio"]);
    expect(capabilities.every((item) => item.available === false)).toBe(true);
    expect(capabilities.every((item) => item.note.length > 0)).toBe(true);
  });
});
