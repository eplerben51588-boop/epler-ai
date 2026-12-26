import { describe, expect, it } from "vitest";
import { buildSubtitleCues, formatSrt, formatVtt, splitSentences } from "../public/media-audio-core.js";

describe("media audio subtitle core", () => {
  it("splits English and CJK sentence punctuation without losing text", () => {
    expect(splitSentences("Hello world! こんにちは。How are you?")).toEqual([
      "Hello world!", "こんにちは。", "How are you?"
    ]);
  });

  it("creates ordered, non-overlapping estimated cues for a long script", () => {
    const cues = buildSubtitleCues("First sentence. Second sentence! Third sentence?", 145);
    expect(cues).toHaveLength(3);
    expect(cues[0].start).toBe(0);
    expect(cues[1].start).toBeGreaterThan(cues[0].end);
    expect(cues[2].start).toBeGreaterThan(cues[1].end);
    expect(cues.every(cue => cue.end > cue.start)).toBe(true);
  });

  it("exports Unicode text and millisecond timestamps to SRT and WebVTT", () => {
    const cues = buildSubtitleCues("Kumusta! こんにちは。");
    const srt = formatSrt(cues);
    const vtt = formatVtt(cues);
    expect(srt).toContain("00:00:00,000 -->");
    expect(srt).toContain("Kumusta!");
    expect(srt).toContain("こんにちは。");
    expect(vtt.startsWith("WEBVTT")).toBe(true);
    expect(vtt).toContain("00:00:00.000 -->");
  });

  it("handles blank scripts safely", () => {
    expect(buildSubtitleCues("   ")).toEqual([]);
    expect(formatSrt([])).toBe("");
    expect(formatVtt([])).toBe("WEBVTT\n\n");
  });
});
