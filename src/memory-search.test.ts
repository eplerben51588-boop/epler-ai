import { describe, expect, it } from "vitest";
import "../public/memory-search.js";

const search = (globalThis as typeof globalThis & {
  EplerMemorySearch?: { filterMemories: (memories: unknown, query: unknown) => unknown[] };
}).EplerMemorySearch;

if (!search) throw new Error("Memory search helper did not initialize.");

describe("Memory Vault search", () => {
  const memories = [
    { title: "EPLER AI", category: "project", content: "Personal assistant" },
    { title: "Travel preference", category: "preference", content: "Quiet hotels" },
    { title: "Budget", category: "note", content: "Monthly planning" }
  ];

  it("returns all records for an empty or whitespace-only query", () => {
    expect(search.filterMemories(memories, "")).toEqual(memories);
    expect(search.filterMemories(memories, "   ")).toEqual(memories);
  });

  it("searches title, category, and content without case sensitivity", () => {
    expect(search.filterMemories(memories, "epler")).toEqual([memories[0]]);
    expect(search.filterMemories(memories, "PREFERENCE")).toEqual([memories[1]]);
    expect(search.filterMemories(memories, "quiet hotels")).toEqual([memories[1]]);
  });

  it("trims the query and returns no records when nothing matches", () => {
    expect(search.filterMemories(memories, "  missing  ")).toEqual([]);
  });

  it("fails safely for non-array records and non-string queries", () => {
    expect(search.filterMemories(null, "anything")).toEqual([]);
    expect(search.filterMemories(memories, null)).toEqual(memories);
  });

  it("handles missing or null searchable fields", () => {
    expect(search.filterMemories([{ title: "Saved" }, null], "saved")).toEqual([{ title: "Saved" }]);
  });
});
