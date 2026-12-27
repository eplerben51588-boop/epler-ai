import { describe, expect, it, vi } from "vitest";
import { normalizeAgentMode, runMultiAgentTask, shouldOrchestrate, type AgentMessage } from "./multi-agent";

const task: AgentMessage[] = [{ role: "user", content: "Build and implement a complete multi-agent orchestration workflow with security and tests." }];

describe("multi-agent orchestration", () => {
  it("normalizes only supported modes", () => {
    expect(normalizeAgentMode("single")).toBe("single");
    expect(normalizeAgentMode("orchestrated")).toBe("orchestrated");
    expect(normalizeAgentMode("auto")).toBe("auto");
    expect(normalizeAgentMode("anything")).toBe("auto");
  });

  it("routes ordinary chat to one model call and complex work to specialists", () => {
    expect(shouldOrchestrate([{ role: "user", content: "Hi there." }])).toBe(false);
    expect(shouldOrchestrate(task)).toBe(true);
    expect(shouldOrchestrate([
      { role: "user", content: "Build a multi-agent orchestration workflow with security and tests." },
      { role: "assistant", content: "I can build that." },
      { role: "user", content: "Do it." }
    ])).toBe(true);
  });

  it("runs planner, analyst, security/quality, then synthesis in order", async () => {
    const runner = vi.fn()
      .mockResolvedValueOnce("Plan: break work into safe stages.")
      .mockResolvedValueOnce("Analysis: identify dependencies and assumptions.")
      .mockResolvedValueOnce("Review: require permission and verify tests.")
      .mockResolvedValueOnce("Here is the coordinated result.");
    const result = await runMultiAgentTask(task, runner);
    expect(runner).toHaveBeenCalledTimes(4);
    expect(result.answer).toBe("Here is the coordinated result.");
    expect(result.specialists.map(item => item.role)).toEqual(["planner", "analyst", "security_quality"]);
    expect(runner.mock.calls[0][1]).toBe(480);
    expect(runner.mock.calls[3][1]).toBe(1200);
  });

  it("fails closed if a specialist call fails rather than pretending the task succeeded", async () => {
    const runner = vi.fn().mockResolvedValueOnce("Plan").mockRejectedValueOnce(new Error("free allocation unavailable"));
    await expect(runMultiAgentTask(task, runner)).rejects.toThrow("free allocation unavailable");
    expect(runner).toHaveBeenCalledTimes(2);
  });

  it("rejects empty specialist output", async () => {
    const runner = vi.fn().mockResolvedValue("");
    await expect(runMultiAgentTask(task, runner)).rejects.toThrow("empty result");
  });
});
