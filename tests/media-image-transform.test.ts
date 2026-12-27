import { describe, expect, it } from "vitest";
import { calculateCenteredCrop } from "../public/media-image-transform.js";

describe("local photo crop geometry", () => {
  it("returns the full image for original aspect ratio", () => {
    expect(calculateCenteredCrop(1600, 900)).toEqual({ x: 0, y: 0, width: 1600, height: 900 });
    expect(calculateCenteredCrop(1600, 900, "original")).toEqual({ x: 0, y: 0, width: 1600, height: 900 });
  });

  it("center-crops a landscape image to square and portrait", () => {
    expect(calculateCenteredCrop(1600, 900, 1)).toEqual({ x: 350, y: 0, width: 900, height: 900 });
    expect(calculateCenteredCrop(1600, 900, 0.8)).toEqual({ x: 440, y: 0, width: 720, height: 900 });
  });

  it("center-crops a portrait image to landscape", () => {
    expect(calculateCenteredCrop(900, 1600, 16 / 9)).toEqual({ x: 0, y: 546.875, width: 900, height: 506.25 });
  });

  it("rejects invalid dimensions and aspect ratios", () => {
    expect(() => calculateCenteredCrop(0, 900)).toThrow(TypeError);
    expect(() => calculateCenteredCrop(900, -1)).toThrow(TypeError);
    expect(() => calculateCenteredCrop(900, 900, 0)).toThrow(TypeError);
    expect(() => calculateCenteredCrop(900, 900, "bad")).toThrow(TypeError);
  });
});
