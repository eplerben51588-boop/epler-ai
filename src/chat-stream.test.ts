import { describe, expect, it } from "vitest";
import { encodeChatSseDone, encodeChatSseEvent } from "./index";

describe("chat server-sent event framing", () => {
  it("encodes JSON events with actual SSE line delimiters", () => {
    expect(new TextDecoder().decode(encodeChatSseEvent({ response: "Hello" })))
      .toBe('data: {"response":"Hello"}\n\n');
  });

  it("keeps the provider-compatible unquoted completion sentinel", () => {
    expect(new TextDecoder().decode(encodeChatSseDone())).toBe("data: [DONE]\n\n");
  });

  it("keeps embedded newlines JSON-escaped inside a single event", () => {
    expect(new TextDecoder().decode(encodeChatSseEvent({ response: "first\nsecond" })))
      .toBe('data: {"response":"first\\nsecond"}\n\n');
  });
});
