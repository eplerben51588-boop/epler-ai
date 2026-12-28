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


describe("chat server-sent event hostile payload framing", () => {
  it("keeps CRLF and event-like content inside one JSON data frame", () => {
    const payload = { response: "first\r\n\ndata: [DONE]\n<script>alert(1)</script>" };
    const frame = new TextDecoder().decode(encodeChatSseEvent(payload));
    const lines = frame.split("\n");
    expect(lines[0].startsWith("data: ")).toBe(true);
    expect(lines[0].slice(6)).not.toContain("\r");
    expect(lines[0].slice(6)).not.toContain("\\n");
    expect(JSON.parse(lines[0].slice(6))).toEqual(payload);
    expect(lines.slice(1)).toEqual(["", ""]);
  });
});
