import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const publicDir = join(root, "public");
const html = readFileSync(join(publicDir, "media-studio.html"), "utf8");

describe("Media Studio page contract", () => {
  it("has unique element IDs and loads existing local modules", () => {
    const ids = [...html.matchAll(/\\bid=["']([^"']+)["']/g)].map(match => match[1]);
    expect(ids.length).toBeGreaterThan(80);
    expect(new Set(ids).size).toBe(ids.length);

    const scripts = [...html.matchAll(/<script\\b[^>]*\\bsrc=["']([^"']+)["'][^>]*>/gi)].map(match => match[1]);
    expect(scripts.length).toBeGreaterThanOrEqual(5);
    for (const src of scripts) {
      expect(src.startsWith("http:" ) || src.startsWith("https:")).toBe(false);
      expect(existsSync(join(publicDir, src))).toBe(true);
    }
  });

  it("keeps statically referenced controls present in the page", () => {
    const ids = new Set([...html.matchAll(/\\bid=["']([^"']+)["']/g)].map(match => match[1]));
    const scripts = [...html.matchAll(/<script\\b[^>]*\\bsrc=["']([^"']+)["'][^>]*>/gi)].map(match => match[1]);
    const selector = /(?:byId|\\$|getElementById)\\(\\s*["']([^"']+)["']\\s*\\)/g;
    for (const src of scripts) {
      const code = readFileSync(join(publicDir, src), "utf8");
      for (const match of code.matchAll(selector)) {
        expect(ids.has(match[1]), src + " references missing element #" + match[1]).toBe(true);
      }
    }
  });

  it("exposes the local media self-test and its result region", () => {
    expect(html).toContain('id="run-media-self-test"');
    expect(html).toContain('id="media-self-test-status"');
    expect(html).toContain('id="media-self-test-details"');
    expect(html).toContain('src="media-diagnostics.js"');
  });
});
