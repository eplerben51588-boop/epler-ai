import { describe, expect, it } from "vitest";
import { getWebmTrackTypes } from "../public/media-webm-core.js";

function vint(value: number) {
  if (value < 127) return [0x80 | value];
  if (value < 16383) return [0x40 | (value >> 8), value & 255];
  throw new Error("test value too large");
}
function element(id: string, payload: number[]) {
  const idBytes = id.length === 8 ? id.match(/../g)!.map((x: string) => parseInt(x, 16)) : [parseInt(id, 16)];
  return [...idBytes, ...vint(payload.length), ...payload];
}
function fixture(types: number[], unknownSegmentSize = false) {
  const entries = types.map((type: number) => element("ae", element("83", [type])));
  const tracks = element("1654ae6b", entries.flat());
  const segment = unknownSegmentSize
    ? [...[0x18,0x53,0x80,0x67,0x01,0xff,0xff,0xff,0xff,0xff,0xff,0xff], ...tracks]
    : element("18538067", tracks);
  return new Uint8Array(segment).buffer;
}

describe("WebM track inspection", () => {
  it("detects video and audio tracks in actual WebM track metadata", () => {
    expect(getWebmTrackTypes(fixture([1, 2]))).toEqual([1, 2]);
  });
  it("detects silent video output without inventing an audio track", () => {
    expect(getWebmTrackTypes(fixture([1]))).toEqual([1]);
  });
  it("handles the unknown-length Segment header used by streaming WebM recorders", () => {
    expect(getWebmTrackTypes(fixture([1, 2], true))).toEqual([1, 2]);
  });
  it("rejects malformed and truncated containers", () => {
    expect(() => getWebmTrackTypes(new ArrayBuffer(4))).toThrow();
    expect(() => getWebmTrackTypes(new Uint8Array([0x18,0x53,0x80,0x67,0x80]).buffer)).toThrow();
  });
});
