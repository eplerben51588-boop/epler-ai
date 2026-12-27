import { describe, expect, it } from "vitest";
import { validateImprovementProposal, validateImprovementTransition } from "./agent-improvement-cycle";
describe("agent improvement cycle",()=>{
  it("requires bounded human-readable proposal fields",()=>{
    expect(validateImprovementProposal({title:"Improve research",weakness:"Low source coverage",proposedChange:"Add source diversity checks",acceptanceCriteria:"Pass source fixture tests"}).title).toBe("Improve research");
    expect(()=>validateImprovementProposal({title:"",weakness:"x",proposedChange:"x",acceptanceCriteria:"x"})).toThrow();
    expect(()=>validateImprovementProposal({title:"x".repeat(121),weakness:"x",proposedChange:"x",acceptanceCriteria:"x"})).toThrow();
  });
  it("requires explicit staged approval and testing",()=>{
    expect(validateImprovementTransition("draft","approved").status).toBe("approved");
    expect(validateImprovementTransition("approved","testing").status).toBe("testing");
    expect(()=>validateImprovementTransition("draft","testing")).toThrow();
    expect(()=>validateImprovementTransition("approved","retained","passed")).toThrow();
  });
  it("requires test evidence before retain or rollback",()=>{
    expect(validateImprovementTransition("testing","retained","All acceptance tests passed.").testEvidence).toContain("acceptance");
    expect(validateImprovementTransition("testing","rolled_back","Regression detected; reverted.").status).toBe("rolled_back");
    expect(()=>validateImprovementTransition("testing","retained","")).toThrow();
    expect(()=>validateImprovementTransition("retained","approved")).toThrow();
  });
});
