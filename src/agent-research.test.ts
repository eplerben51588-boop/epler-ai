import { describe, expect, it, vi } from "vitest";
import { buildWikipediaContext, searchWikipedia, selectWikipediaQuery } from "./agent-research";
describe("free read-only Wikipedia research", () => {
  it("selects only explicit Wikipedia research requests", () => {
    expect(selectWikipediaQuery("Search Wikipedia for photosynthesis")).toBe("photosynthesis");
    expect(selectWikipediaQuery("Look up on Wikipedia the Apollo program")).toBe("the Apollo program");
    expect(selectWikipediaQuery("Search the whole internet for photosynthesis")).toBeNull();
  });
  it("calls only the fixed Wikimedia endpoint and safely formats snippets", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      query:{ search:[{ title:"Photosynthesis", snippet:"<span class=\"searchmatch\">Photosynthesis</span> converts &amp; stores energy." }] }
    }), { status:200, headers:{ "content-type":"application/json" } }));
    const result = await searchWikipedia("photosynthesis", fetcher);
    expect(result.ok).toBe(true);
    expect(result.items[0].snippet).toBe("Photosynthesis converts & stores energy.");
    expect(result.items[0].url).toBe("https://en.wikipedia.org/wiki/Photosynthesis");
    expect(fetcher.mock.calls[0][0]).toContain("https://en.wikipedia.org/w/api.php?");
    expect(buildWikipediaContext(result)).toContain(result.items[0].url);
  });
  it("rejects unsafe or oversized input without making a network call", async () => {
    const fetcher = vi.fn();
    const result = await searchWikipedia("x".repeat(200), fetcher);
    expect(result.ok).toBe(false);
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("reports HTTP errors and timeouts without throwing", async () => {
    const httpFailure = await searchWikipedia("test query", vi.fn().mockResolvedValue(new Response("", { status:503 })));
    expect(httpFailure.ok).toBe(false);
    const timeout = await searchWikipedia("test query", vi.fn().mockRejectedValue(new Error("timeout")));
    expect(timeout.error).toContain("timed out");
  });
});
