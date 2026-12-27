import { describe, expect, it } from "vitest";
import { AGENT_OPERATING_PROTOCOL, buildAgentSystemPrompt } from "./agent-runtime";

describe("EPLER AI agent operating protocol", () => {
  it("defines a verifiable task lifecycle and specialist review modes", () => {
    expect(AGENT_OPERATING_PROTOCOL).toContain("Understand:");
    expect(AGENT_OPERATING_PROTOCOL).toContain("Verify:");
    expect(AGENT_OPERATING_PROTOCOL).toContain("SPECIALIST REVIEW MODES:");
    expect(AGENT_OPERATING_PROTOCOL).toContain("not separate agents or external services");
  });

  it("preserves the core prompt and adds permission and evidence safeguards", () => {
    const prompt = buildAgentSystemPrompt("Core assistant identity.");
    expect(prompt).toContain("Core assistant identity.");
    expect(prompt).toContain("RESEARCH AND EVIDENCE:");
    expect(prompt).toContain("ACTION AND PERMISSION BOUNDARIES:");
    expect(prompt).toContain("Approval does not create technical access");
  });

  it("trims an empty core prompt safely", () => {
    expect(buildAgentSystemPrompt("")).toBe(AGENT_OPERATING_PROTOCOL);
  });

  it("includes a quality gate for completeness, evidence, calculations and verification", () => {
    expect(AGENT_OPERATING_PROTOCOL).toContain("ANSWER QUALITY GATE:");
    expect(AGENT_OPERATING_PROTOCOL).toContain("Cite only sources actually retrieved");
    expect(AGENT_OPERATING_PROTOCOL).toContain("Do not equate a successful build with a real-device or production test.");
  });

});
