import { describe, expect, it, vi } from "vitest";
import { RunwayProviderError, RunwayVideoProvider } from "./runway";
describe("Runway video provider", () => {
  it("submits a text-to-video task with required API version header", async () => {
    const fetcher = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => Response.json({ id: "task_12345678" }));
    const result = await new RunwayVideoProvider({ apiKey: "secret" }, fetcher).submit("text_to_video", { model: "gen4_turbo", promptText: "A cinematic product reveal" });
    expect(result.id).toBe("task_12345678");
    expect((fetcher.mock.calls[0][1] as RequestInit).headers).toMatchObject({ authorization: "Bearer secret", "X-Runway-Version": "2024-11-06" });
  });
  it("checks task status and cancels a task", async () => {
    const fetcher = vi.fn((_url: RequestInfo | URL, _init?: RequestInit) => Promise.resolve(new Response()))
      .mockResolvedValueOnce(Response.json({ id: "task_12345678", status: "SUCCEEDED", output: ["https://cdn.example/v.mp4"] }))
      .mockResolvedValueOnce(new Response(null, { status: 200 }));
    const p = new RunwayVideoProvider({ apiKey: "secret" }, fetcher);
    expect((await p.status("task_12345678")).status).toBe("SUCCEEDED");
    await p.cancel("task_12345678");
    expect((fetcher.mock.calls[1][1] as RequestInit).method).toBe("DELETE");
  });
  it("rejects invalid task IDs and missing credentials", async () => {
    const p = new RunwayVideoProvider({});
    await expect(p.status("../bad")).rejects.toBeInstanceOf(RunwayProviderError);
    await expect(p.submit("text_to_video", {})).rejects.toThrow("API key");
  });
});
