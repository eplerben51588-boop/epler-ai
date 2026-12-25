import { describe, expect, it, vi } from "vitest";
import { ReplicateProviderError, ReplicateVideoProvider } from "./replicate";
describe("Replicate video provider", () => {
  it("creates an official-model prediction", async () => {
    const fetcher = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => Response.json({ id: "pred_12345678", status: "starting" }));
    const result = await new ReplicateVideoProvider({ apiToken: "secret", model: "owner/video-model" }, fetcher).submit({ prompt: "A cinematic product video" });
    expect(result.status).toBe("starting");
    expect(String(fetcher.mock.calls[0][0])).toContain("/v1/models/owner/video-model/predictions");
    expect((fetcher.mock.calls[0][1] as RequestInit).headers).toMatchObject({ authorization: "Bearer secret" });
  });
  it("creates versioned predictions and polls/cancels", async () => {
    const fetcher = vi.fn((_url: RequestInfo | URL, _init?: RequestInit) => Promise.resolve(new Response()))
      .mockResolvedValueOnce(Response.json({ id: "pred_12345678", status: "processing" }))
      .mockResolvedValueOnce(Response.json({ id: "pred_12345678", status: "succeeded", output: ["https://replicate.delivery/video.mp4"] }))
      .mockResolvedValueOnce(new Response(null, { status: 200 }));
    const p = new ReplicateVideoProvider({ apiToken: "secret", version: "a".repeat(64) }, fetcher);
    await p.submit({ prompt: "test" });
    expect((await p.status("pred_12345678")).status).toBe("succeeded");
    await p.cancel("pred_12345678");
    expect((fetcher.mock.calls[2][1] as RequestInit).method).toBe("POST");
  });
  it("validates model identifiers, IDs, and credentials", async () => {
    await expect(new ReplicateVideoProvider({ apiToken: "secret", model: "../x" }, vi.fn()).submit({})).rejects.toBeInstanceOf(ReplicateProviderError);
    await expect(new ReplicateVideoProvider({ apiToken: "secret", model: "owner/model" }, vi.fn()).status("bad/id")).rejects.toBeInstanceOf(ReplicateProviderError);
    await expect(new ReplicateVideoProvider({ model: "owner/model" }, vi.fn()).submit({})).rejects.toThrow("token");
  });
});
