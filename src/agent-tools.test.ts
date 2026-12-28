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
  it("rejects malformed runtime tool calls without throwing", () => {
    expect(executeAgentTool(null)).toMatchObject({ name:"unknown", ok:false });
    expect(executeAgentTool(undefined)).toMatchObject({ name:"unknown", ok:false });
    expect(executeAgentTool("calculator")).toMatchObject({ name:"unknown", ok:false });
    expect(executeAgentTool({ name:"not-approved", arguments:{} })).toMatchObject({ name:"unknown", ok:false });
    expect(executeAgentTool({ name:"calculator", arguments:null })).toMatchObject({ name:"calculator", ok:false });
    expect(executeAgentTool({ name:"calculator", arguments:[] })).toMatchObject({ name:"calculator", ok:false });
    expect(executeAgentTool({ name:"calculator", arguments:{ expression:{ code:"process.exit()" } } })).toMatchObject({ name:"calculator", ok:false });
  });

  it("does not select a tool for ordinary chat or arbitrary execution requests", () => {
    expect(selectAgentTool("Tell me about artificial intelligence.")).toBeNull();
    expect(selectAgentTool("Run arbitrary JavaScript from this text")).toBeNull();
  });

  it("routes percentage questions to a bounded deterministic tool before generic calculation", () => {
    const call = selectAgentTool("What is 15% of 240?");
    expect(call).toEqual({ name:"percentage", arguments:{ percent:15, value:240 } });
    expect(executeAgentTool(call!).output).toBe("36");
    expect(executeAgentTool({ name:"percentage", arguments:{ percent:Infinity, value:10 } }).ok).toBe(false);
  });
  it("calculates signed calendar-day differences and rejects invalid dates", () => {
    const call = selectAgentTool("Days between 2026-01-01 and 2026-01-11");
    expect(call?.name).toBe("date_difference");
    expect(executeAgentTool(call!).output).toBe("10 days");
    expect(executeAgentTool({ name:"date_difference", arguments:{ start:"2026-02-30", end:"2026-03-01" } }).ok).toBe(false);
    expect(executeAgentTool({ name:"date_difference", arguments:{ start:"2026-01-10", end:"2026-01-01" } }).output).toBe("-9 days");
  });
});
