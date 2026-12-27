import { describe, expect, it, vi } from "vitest";
import { analyzeResearchEvidence, buildPublicResearchContext, searchPublicSources, selectPublicResearchQuery, selectWikipediaQuery, type PublicResearchResult } from "./agent-research";

describe("free multi-index public research", () => {
  it("selects explicit research commands without hijacking ordinary chat", () => {
    expect(selectPublicResearchQuery("Search the web for renewable energy storage")).toBe("renewable energy storage");
    expect(selectPublicResearchQuery("Research quantum computing")).toBe("quantum computing");
    expect(selectPublicResearchQuery("What do you think about quantum computing?")).toBeNull();
    expect(selectWikipediaQuery("Search Wikipedia for photosynthesis")).toBe("photosynthesis");
  });

  it("queries fixed public endpoints and returns attributed results", async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("wikipedia.org")) return new Response(JSON.stringify({ query:{ search:[{ title:"Solar energy", snippet:"Solar energy converts sunlight." }] } }), { status:200 });
      if (url.includes("crossref.org")) return new Response(JSON.stringify({ message:{ items:[{ title:["Solar cells"], URL:"https://doi.org/10.1000/example", "container-title":["Journal"], "published-print":{"date-parts":[[2025,5,1]]} }] } }), { status:200 });
      if (url.includes("export.arxiv.org")) return new Response("<feed><entry><title>Solar forecasting</title><summary>Forecasting methods</summary><id>https://arxiv.org/abs/1234.5678</id></entry></feed>", { status:200 });
      return new Response(JSON.stringify({ resultList:{ result:[{ title:"Solar medicine", pmid:"12345", abstractText:"A biomedical abstract." }] } }), { status:200 });
    });
    const result = await searchPublicSources("solar energy", fetcher as typeof fetch);
    expect(result.ok).toBe(true);
    expect(result.items.map(item => item.source)).toEqual(["Wikipedia","Crossref","arXiv","Europe PMC"]);
    const context = buildPublicResearchContext(result);
    expect(context).toContain("not a complete crawl of the web");
    expect(context).toContain("https://doi.org/10.1000/example");\n    expect(context).toContain("Published: 2025-05-01");\n    expect(context).toContain("Evidence scores:");
  });

  it("rejects oversized input before any outbound request", async () => {
    const fetcher = vi.fn();
    const result = await searchPublicSources("q".repeat(200), fetcher as typeof fetch);
    expect(result.ok).toBe(false);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("returns partial success when some free indexes are unavailable", async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).includes("wikipedia.org")) return new Response(JSON.stringify({ query:{ search:[{ title:"One result", snippet:"A snippet." }] } }), { status:200 });
      throw new Error("network down");
    });
    const result = await searchPublicSources("some research", fetcher as typeof fetch);
    expect(result.ok).toBe(true);
    expect(result.items).toHaveLength(1);
    expect(result.errors).toHaveLength(3);
  });
});
