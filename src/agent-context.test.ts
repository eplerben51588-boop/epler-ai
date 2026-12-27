import { describe, expect, it } from "vitest";
import { compactChatHistory } from "./agent-context";
import type { ChatMessage } from "./types";

describe("bounded chat context", () => {
  it("keeps the latest user request and recent turns within the budget", () => {
    const messages: ChatMessage[] = [
      { role:"user", content:"Opening request" },
      { role:"assistant", content:"First answer" },
      { role:"user", content:"Follow-up" },
      { role:"assistant", content:"Second answer" },
      { role:"user", content:"Latest instruction" }
    ];
    const result = compactChatHistory(messages, 40, 4);
    expect(result.messages.some(message => message.content === "Latest instruction")).toBe(true);
    expect(result.includedCharacters).toBeLessThanOrEqual(40);
    expect(result.messages.map(message => message.content)).toEqual(["Follow-up","Second answer","Latest instruction"]);
  });

  it("bounds old oversized turns but preserves the latest user message", () => {
    const messages: ChatMessage[] = [
      { role:"user", content:"x".repeat(10_000) },
      { role:"assistant", content:"y".repeat(10_000) },
      { role:"user", content:"latest" }
    ];
    const result = compactChatHistory(messages, 7_000, 3);
    expect(result.messages.some(message => message.content === "latest")).toBe(true);
    expect(result.includedCharacters).toBeLessThanOrEqual(7_000);
    expect(result.messages.find(message => message.role === "assistant")?.content).toHaveLength(6_000);
  });

  it("rejects histories without a user turn and invalid limits", () => {
    expect(() => compactChatHistory([{ role:"assistant", content:"hello" }])).toThrow("user message");
    expect(() => compactChatHistory([], 0)).toThrow("positive integers");
  });

  it("reports how much history was compacted without exposing content", () => {
    const messages: ChatMessage[] = [
      { role:"user", content:"A".repeat(100) },
      { role:"assistant", content:"B".repeat(100) },
      { role:"user", content:"current" }
    ];
    const result = compactChatHistory(messages, 50, 2);
    expect(result).toMatchObject({ originalMessages:3, includedMessages:1, originalCharacters:207, includedCharacters:7 });
  });
});
