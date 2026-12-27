import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const html = readFileSync(join(root, "public", "media-studio.html"), "utf8");
const tools = readFileSync(join(root, "public", "media-tools.js"), "utf8");

describe("Media Studio photo editing controls", () => {
  it("provides all crop and transform controls", () => {
    for (const id of ["photo-crop", "photo-rotate-left", "photo-rotate-right", "photo-flip", "photo-reset"]) {
      expect(html).toContain('id="' + id + '"');
      expect(tools).toContain('byId("' + id + '")');
    }
  });

  it("supports original, square, portrait, story and landscape crop presets", () => {
    for (const value of ["original", "1", "0.8", "0.5625", "1.7777777778"]) {
      expect(html).toContain('value="' + value + '"');
    }
    expect(tools).toContain("calculateCenteredCrop");
    expect(tools).toContain("photoQuarterTurns");
    expect(tools).toContain("photoFlipX");
  });
});
