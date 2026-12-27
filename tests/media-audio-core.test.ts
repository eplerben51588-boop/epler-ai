import { describe, expect, it } from "vitest";
import { buildSubtitleCues, formatSrt, formatVtt, parseSubtitleFile, splitSentences } from "../public/media-audio-core.js";

describe("local audio and subtitle helpers", () => {
  it("splits English and CJK sentences and handles empty input", () => {
    expect(splitSentences("  Hello world!  你好。Next? ")).toEqual(["Hello world!", "你好。", "Next?"]);
    expect(splitSentences("   ")).toEqual([]);
  });

  it("creates ordered, non-overlapping cues with bounded durations", () => {
    const cues = buildSubtitleCues("One sentence. A much longer second sentence with several words!");
    expect(cues).toHaveLength(2);
    expect(cues[0].index).toBe(1);
    expect(cues[1].start).toBeGreaterThan(cues[0].end);
    for (const cue of cues) {
      expect(cue.end - cue.start).toBeGreaterThanOrEqual(1.6);
      expect(cue.end - cue.start).toBeLessThanOrEqual(8);
    }
    expect(buildSubtitleCues("")).toEqual([]);
  });

  it("exports SRT and WebVTT timestamps and round-trips their cue text", () => {
    const cues = [{ index: 1, start: 1.25, end: 3.5, text: "A caption" }];
    const srt = formatSrt(cues);
    const vtt = formatVtt(cues);
    expect(srt).toContain("00:00:01,250 --> 00:00:03,500");
    expect(vtt).toContain("00:00:01.250 --> 00:00:03.500");
    expect(parseSubtitleFile(srt).map(cue => cue.text)).toEqual(["A caption"]);
    expect(parseSubtitleFile(vtt).map(cue => cue.text)).toEqual(["A caption"]);
  });

  it("parses BOM, CRLF, cue settings and strips markup", () => {
    const source = "\uFEFFWEBVTT\r\n\r\n00:00:01.000 --> 00:00:02.500 align:start\r\n<b>Hello</b> world\r\n";
    expect(parseSubtitleFile(source)).toEqual([{ index: 1, start: 1, end: 2.5, text: "Hello world" }]);
  });

  it("ignores malformed, reversed and out-of-range timestamps", () => {
    const source = [
      "1\n00:00:99,000 --> 00:01:00,000\nBad seconds",
      "2\n00:60:00,000 --> 01:00:01,000\nBad minutes",
      "3\n00:00:02,000 --> 00:00:01,000\nReversed",
      "4\nnot-a-time --> 00:00:03,000\nMalformed"
    ].join("\n\n");
    expect(parseSubtitleFile(source)).toEqual([]);
  });
});
