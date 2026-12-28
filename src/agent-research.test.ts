import { describe, expect, it, vi } from "vitest";
import { analyzeResearchEvidence, buildPublicResearchContext, buildPublicResearchReport, isValidPublicResearchItem, searchPublicSources, selectPublicResearchQuery, selectWikipediaQuery, type PublicResearchResult } from "./agent-research";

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
    expect(context).toContain("https://doi.org/10.1000/example");
    expect(context).toContain("Published: 2025-05-01");
    expect(context).toContain("Evidence scores:");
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

  it("keeps valid siblings when public indexes return malformed individual records", async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("wikipedia.org")) return new Response(JSON.stringify({ query:{ search:[null, "bad row", { title:"Valid Wikipedia record", snippet:"A useful encyclopedia result." }] } }), { status:200 });
      if (url.includes("crossref.org")) return new Response(JSON.stringify({ message:{ items:[null, 7, {}, { title:["Valid Crossref paper"], URL:"https://doi.org/10.1000/valid", "container-title":["Journal"] }] } }), { status:200 });
      if (url.includes("export.arxiv.org")) return new Response("<feed><entry><title>Valid arXiv record</title><summary>Research summary</summary><id>https://arxiv.org/abs/1234.5678</id></entry></feed>", { status:200 });
      return new Response(JSON.stringify({ resultList:{ result:[null, false, { title:"Valid Europe PMC record", pmid:"54321", abstractText:"A biomedical result." }] } }), { status:200 });
    });
    const result = await searchPublicSources("valid research records", fetcher as typeof fetch);
    expect(result.ok).toBe(true);
    expect(result.items.map(item => item.title)).toEqual([
      "Valid Wikipedia record", "Valid Crossref paper", "Valid arXiv record", "Valid Europe PMC record"
    ]);
    expect(result.errors).toHaveLength(0);
  });

  it("bounds JSON and XML response bodies while preserving valid results from other indexes", async () => {
    const oversizedJson = JSON.stringify({ payload: "x".repeat(1_000_001) });
    const oversizedXml = "<feed>" + "x".repeat(1_000_001) + "</feed>";
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("wikipedia.org")) return new Response(oversizedJson, { status:200 });
      if (url.includes("crossref.org")) return new Response(JSON.stringify({ message:{ items:[{ title:["Valid Crossref paper"], URL:"https://doi.org/10.1000/valid" }] } }), { status:200 });
      if (url.includes("export.arxiv.org")) return new Response(oversizedXml, { status:200 });
      return new Response(JSON.stringify({ resultList:{ result:[{ title:"Valid Europe PMC record", pmid:"54321" }] } }), { status:200 });
    });

    const result = await searchPublicSources("bounded research response", fetcher as typeof fetch);
    expect(result.ok).toBe(true);
    expect(result.items.map(item => item.source)).toEqual(["Crossref", "Europe PMC"]);
    expect(result.errors).toHaveLength(2);
    expect(result.errors.some(error => error.startsWith("Wikipedia:") && error.includes("1000000-byte limit"))).toBe(true);
    expect(result.errors.some(error => error.startsWith("arXiv:") && error.includes("1000000-byte limit"))).toBe(true);
  });

  it("treats malformed result collections as empty without failing other indexes", async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("wikipedia.org")) return new Response(JSON.stringify({ query:{ search:{ title:"not an array" } } }), { status:200 });
      if (url.includes("crossref.org")) return new Response(JSON.stringify({ message:{ items:{ title:"not an array" } } }), { status:200 });
      if (url.includes("export.arxiv.org")) return new Response("<feed></feed>", { status:200 });
      return new Response(JSON.stringify({ resultList:{ result:"not an array" } }), { status:200 });
    });
    const result = await searchPublicSources("malformed collections", fetcher as typeof fetch);
    expect(result.ok).toBe(false);
    expect(result.items).toHaveLength(0);
    expect(result.sources).toEqual(["Wikipedia", "Crossref", "arXiv", "Europe PMC"]);
    expect(result.errors).toHaveLength(0);
  });

  it("ranks relevant dated scholarly evidence and reports coverage", () => {
    const result: PublicResearchResult = { ok:true, query:"solar cell efficiency", sources:["Crossref","Wikipedia"], errors:[],
      items:[
        {source:"Wikipedia",title:"Solar cells",snippet:"Solar cell efficiency converts sunlight into electricity.",url:"https://en.wikipedia.org/wiki/Solar_cell"},
        {source:"Crossref",title:"Solar cell efficiency measurements",snippet:"Solar cell efficiency reached 26% in laboratory measurements.",url:"https://doi.org/10.1234/solar",publishedAt:"2026-01-01"}
      ]};
    const analysis=analyzeResearchEvidence(result,"solar cell efficiency",new Date("2026-12-01T00:00:00Z"));
    expect(analysis.rankedItems[0].source).toBe("Crossref");
    expect(analysis.rankedItems[0].freshnessScore).not.toBeNull();
    expect(analysis.evidenceCoverage).toMatchObject({total:2,independentSources:2,scholarlySources:1,datedItems:1});
  });

  it("deduplicates repeated URLs and flags numeric differences as potential disagreements", () => {
    const result: PublicResearchResult = { ok:true, query:"solar efficiency", sources:["Crossref","Europe PMC"], errors:[],
      items:[
        {source:"Crossref",title:"Solar panel efficiency results",snippet:"Solar panel efficiency reached 22% in tests.",url:"https://doi.org/10.1234/a"},
        {source:"Europe PMC",title:"Solar panel efficiency results",snippet:"Solar panel efficiency reached 25% in tests.",url:"https://doi.org/10.1234/b"},
        {source:"Crossref",title:"Duplicate record",snippet:"Same record.",url:"https://doi.org/10.1234/a"}
      ]};
    const analysis=analyzeResearchEvidence(result);
    expect(analysis.rankedItems).toHaveLength(2);
    expect(analysis.duplicateGroups).toHaveLength(1);
    expect(analysis.potentialDisagreements).toHaveLength(1);
    expect(analysis.potentialDisagreements[0].note).toContain("not proof of contradiction");
  });

  it("rejects unsafe source origins, credentials, and impossible publication dates", () => {
    expect(isValidPublicResearchItem({source:"Wikipedia",title:"Topic",snippet:"A source snippet.",url:"https://en.wikipedia.org/wiki/Topic"})).toBe(true);
    expect(isValidPublicResearchItem({source:"Wikipedia",title:"Topic",snippet:"A source snippet.",url:"https://evil.example/wiki/Topic"})).toBe(false);
    expect(isValidPublicResearchItem({source:"arXiv",title:"Topic",snippet:"A source snippet.",url:"https://arxiv.org.evil.example/abs/1234"})).toBe(false);
    expect(isValidPublicResearchItem({source:"Crossref",title:"Topic",snippet:"A source snippet.",url:"https://user:pass@doi.org/10.1234/example"})).toBe(false);
    expect(isValidPublicResearchItem({source:"Crossref",title:"Topic",snippet:"A source snippet.",url:"https://publisher.example/article/123"})).toBe(false);
    expect(isValidPublicResearchItem({source:"Crossref",title:"Topic",snippet:"A source snippet.",url:"https://doi.org./10.1234/example"})).toBe(false);
    expect(isValidPublicResearchItem({source:"Crossref",title:"Topic",snippet:"A source snippet.",url:"https://doi.org:8443/10.1234/example"})).toBe(false);
    expect(isValidPublicResearchItem({source:"Crossref",title:"Topic",snippet:"A source snippet.",url:"https://doi.org/10.1234/example?redirect=https://evil.example"})).toBe(false);
    expect(isValidPublicResearchItem({source:"Crossref",title:"Topic",snippet:"A source snippet.",url:"https://doi.org/10.1234/example#fragment"})).toBe(false);
    expect(isValidPublicResearchItem({source:"Crossref",title:"Topic",snippet:"A source snippet.",url:"https://doi.org/not-a-doi"})).toBe(false);
    expect(isValidPublicResearchItem({source:"Crossref",title:"Topic",snippet:"A source snippet.",url:"https://doi.org/10.1234/bad%ZZencoding"})).toBe(false);
    expect(isValidPublicResearchItem({source:"Wikipedia",title:"Topic",snippet:"A source snippet.",url:"https://en.wikipedia.org/w/api.php"})).toBe(false);
    expect(isValidPublicResearchItem({source:"arXiv",title:"Topic",snippet:"A source snippet.",url:"https://arxiv.org/pdf/1234.5678"})).toBe(false);
    expect(isValidPublicResearchItem({source:"Europe PMC",title:"Topic",snippet:"A source snippet.",url:"https://europepmc.org/article/MED/12345"})).toBe(true);
    expect(isValidPublicResearchItem({source:"Europe PMC",title:"Topic",snippet:"A source snippet.",url:"https://europepmc.org/article/MED/12345/extra"})).toBe(false);
    expect(isValidPublicResearchItem({source:"Crossref",title:"Topic",snippet:"A source snippet.",url:"https://doi.org/10.1234/example"})).toBe(true);
    expect(isValidPublicResearchItem({source:"Crossref",title:"Topic",snippet:"A source snippet.",url:"https://doi.org/10.1234/example",publishedAt:2026} as unknown as Parameters<typeof isValidPublicResearchItem>[0])).toBe(false);
    expect(isValidPublicResearchItem({source:"Crossref",title:"Topic",snippet:"A source snippet.",url:"https://doi.org/10.1234/example",publishedAt:"2026-02-30"})).toBe(false);
    expect(isValidPublicResearchItem({source:"Europe PMC",title:"Topic",snippet:"A source snippet.",url:"https://europepmc.org/article/MED/123",publishedAt:"2026-13"})).toBe(false);
    expect(isValidPublicResearchItem({source:"Crossref",title:"Topic",snippet:"A source snippet.",url:"https://doi.org/10.1234/example",publishedAt:"2024-02-29"})).toBe(true);
  });

  it("excludes malformed source records before ranking or evidence coverage", () => {
    const result: PublicResearchResult = {ok:true,query:"solar research",sources:["Wikipedia","Crossref"],errors:[],items:[
      {source:"Wikipedia",title:"Valid topic",snippet:"Solar research overview.",url:"https://en.wikipedia.org/wiki/Solar_energy"},
      {source:"Wikipedia",title:"Spoofed topic",snippet:"Solar research result.",url:"https://en.wikipedia.org.evil.example/wiki/Solar"},
      {source:"Crossref",title:"Impossible date",snippet:"Solar research paper.",url:"https://doi.org/10.1234/test",publishedAt:"2026-02-30"}
    ]};
    const analysis=analyzeResearchEvidence(result);
    expect(analysis.rankedItems).toHaveLength(1);
    expect(analysis.evidenceCoverage.total).toBe(1);
    expect(analysis.rankedItems.some(item => item.title === "Impossible date")).toBe(false);
  });

  it("does not invent freshness when dates are missing or malformed", () => {
    const result: PublicResearchResult = {ok:true,query:"test query",sources:["Wikipedia"],errors:[],
      items:[{source:"Wikipedia",title:"Test topic",snippet:"A useful test topic.",url:"https://en.wikipedia.org/wiki/Test_topic",publishedAt:"unknown"}]};
    expect(analyzeResearchEvidence(result).rankedItems[0].freshnessScore).toBeNull();
  });


  it("builds a structured, cited report with explicit limitations and verification steps", () => {
    const result: PublicResearchResult = {
      ok:true, query:"solar cell efficiency", sources:["Crossref","Wikipedia"], errors:["arXiv: timeout"],
      items:[
        {source:"Crossref",title:"Solar cell efficiency measurements",snippet:"Solar cell efficiency reached 26% in laboratory measurements.",url:"https://doi.org/10.1234/solar",publishedAt:"2026-01-01"},
        {source:"Wikipedia",title:"Solar cells",snippet:"Solar cell efficiency converts sunlight into electricity.",url:"https://en.wikipedia.org/wiki/Solar_cell"}
      ]
    };
    const report=buildPublicResearchReport(result);
    expect(report.title).toContain("solar cell efficiency");
    expect(report.findings[0].citation).toMatch(/^https:\/\//);
    expect(report.coverage.total).toBe(2);
    expect(report.limitations.some(item=>item.includes("Unavailable indexes"))).toBe(true);
    expect(report.nextVerificationSteps.length).toBeGreaterThanOrEqual(3);
    expect(report.executiveSummary).toContain("not independently established facts");
    expect(buildPublicResearchContext(result)).toContain("STRUCTURED REPORT OUTLINE");
  });

  it("does not fabricate conclusions when no sources return records", () => {
    const report=buildPublicResearchReport({ok:false,query:"empty query",items:[],sources:[],errors:["Crossref: timeout"]});
    expect(report.findings).toHaveLength(0);
    expect(report.executiveSummary).toContain("No usable records");
    expect(report.limitations.some(item=>item.includes("No records were retrieved"))).toBe(true);
  });

});
