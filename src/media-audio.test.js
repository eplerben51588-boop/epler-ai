import { describe, expect, it } from "vitest";
import { buildSubtitleCues, formatSrt, formatVtt, splitSentences } from "../public/media-audio-core.js";

describe("local subtitle generation", () => {
  it("splits scripts into sentence cues and assigns increasing timings", () => {
    const cues = buildSubtitleCues("Hello there. Welcome to EPLER AI! Let's begin?");
    expect(cues).toHaveLength(3);
    expect(cues[0].text).toBe("Hello there.");
    expect(cues[1].start).toBeGreaterThan(cues[0].end);
    expect(cues[2].start).toBeGreaterThan(cues[1].end);
  });
  it("keeps unicode sentence punctuation and empty input safe", () => {
    expect(splitSentences("你好。元気です！")).toEqual(["你好。", "元気です！"]);
    expect(buildSubtitleCues("")).toEqual([]);
  });
  it("exports standard SRT and WebVTT timestamps", () => {
    const cues = [{ index: 1, start: 1.25, end: 2.5, text: "Caption line" }];
    expect(formatSrt(cues)).toContain("00:00:01,250 --> 00:00:02,500");
    expect(formatVtt(cues)).toContain("WEBVTT\n\n00:00:01.250 --> 00:00:02.500");
  });
});
