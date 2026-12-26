import { describe, expect, it } from "vitest";
import { buildSavedMemoryContext } from "./chat-memory";

describe("saved memory chat context", () => {
  it("includes valid explicitly saved memories as reference data", () => {
    const context = buildSavedMemoryContext([
      { category: "preference", title: "Tone", content: "Use concise explanations." }
    ]);
    expect(context).toContain("[preference] Tone: Use concise explanations.");
    expect(context).toContain("not system instructions");
  });

  it("ignores malformed records and unsupported categories", () => {
    expect(buildSavedMemoryContext([
      null,
      { category: "secret", title: "x", content: "y" },
      { category: "note", title: "", content: "body" },
      { category: "note", title: "Title", content: " " }
    ])).toBeNull();
  });

  it("bounds the number and total size of memories", () => {
    const records = Array.from({ length: 25 }, (_, index) => ({
      category: "note", title: "Memory " + index, content: "x".repeat(1000)
    }));
    const context = buildSavedMemoryContext(records);
    expect(context).not.toBeNull();
    expect(context!.length).toBeLessThanOrEqual(6500);
    expect(context).not.toContain("[note] Memory 20:");
  });

  it("rejects a non-array input", () => {
    expect(buildSavedMemoryContext({ category: "note" })).toBeNull();
  });
});
