import { describe, expect, it } from "vitest";
import { buildToolContext, executeAgentTool, selectAgentTool } from "./agent-tools";

describe("EPLER bounded agent tools", () => {
  it("selects and executes safe arithmetic without eval", () => {
    const call = selectAgentTool("Calculate (12 + 8) * 3 / 2");
    expect(call).toEqual({ name:"calculator", arguments:{ expression:"(12 + 8) * 3 / 2" } });
    expect(executeAgentTool(call!).output).toBe("30");
  });
  it("rejects division by zero and unsafe expression characters", () => {
    expect(executeAgentTool({ name:"calculator", arguments:{ expression:"4 / 0" } }).ok).toBe(false);
    expect(selectAgentTool("calculate process.exit()")).toBeNull();
  });
  it("converts supported units and rejects incompatible dimensions", () => {
    const call = selectAgentTool("Convert 5 km to m");
    expect(executeAgentTool(call!).output).toBe("5000 m");
    expect(executeAgentTool({ name:"unit_converter", arguments:{ value:2, from:"kg", to:"km" } }).ok).toBe(false);
  });
  it("supports a time zone and rejects invalid time zones safely", () => {
    const call = selectAgentTool("What time is it in Asia/Manila?");
    expect(call?.name).toBe("current_time");
    expect(executeAgentTool(call!).ok).toBe(true);
    expect(selectAgentTool("What time is it?", "Asia/Manila")?.arguments.timeZone).toBe("Asia/Manila");
    expect(selectAgentTool("What time is it in Manila?")?.arguments.timeZone).toBe("Asia/Manila");
    expect(executeAgentTool({ name:"current_time", arguments:{ timeZone:"Not/AZone" } }).ok).toBe(false);
  });
  it("counts bounded text and reports the actual tool result as context", () => {
    const call = selectAgentTool('Count words in "hello from EPLER AI"');
    const result = executeAgentTool(call!);
    expect(JSON.parse(result.output)).toMatchObject({ words:4, characters:19 });
    expect(buildToolContext(result)).toContain("Status: success");
  });
  it("does not select a tool for ordinary chat or arbitrary execution requests", () => {
    expect(selectAgentTool("Tell me about artificial intelligence.")).toBeNull();
    expect(selectAgentTool("Run arbitrary JavaScript from this text")).toBeNull();
  });
});
