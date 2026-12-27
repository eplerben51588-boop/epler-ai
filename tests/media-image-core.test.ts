import { describe, expect, it } from "vitest";
import { enhanceImagePixels } from "../public/media-image-core.js";

describe("local image enhancement pixel kernel", () => {
  it("leaves RGB unchanged when both controls are zero and preserves alpha", () => {
    const base = new Uint8ClampedArray([100, 120, 140, 77, 20, 30, 40, 255]);
    const soft = new Uint8ClampedArray([80, 100, 120, 0, 40, 50, 60, 0]);
    expect(enhanceImagePixels(base, soft, 0, 0)).toEqual(base);
  });
  it("smooths toward blurred pixels and sharpens high-frequency residuals", () => {
    const base = new Uint8ClampedArray([100, 100, 100, 255]);
    const soft = new Uint8ClampedArray([80, 80, 80, 0]);
    expect(enhanceImagePixels(base, soft, 0, 0.5)).toEqual(new Uint8ClampedArray([90, 90, 90, 255]));
    expect(enhanceImagePixels(base, soft, 0.5, 0)).toEqual(new Uint8ClampedArray([110, 110, 110, 255]));
  });
  it("clamps controls and output values to safe ranges", () => {
    const base = new Uint8ClampedArray([250, 5, 100, 33]);
    const soft = new Uint8ClampedArray([0, 250, 100, 0]);
    expect(enhanceImagePixels(base, soft, 9, -3)).toEqual(new Uint8ClampedArray([255, 0, 100, 33]));
  });
  it("rejects malformed or mismatched pixel buffers", () => {
    expect(() => enhanceImagePixels([1, 2, 3], [1, 2, 3])).toThrow(TypeError);
    expect(() => enhanceImagePixels([1, 2, 3, 4], [1, 2, 3])).toThrow(TypeError);
  });
});
