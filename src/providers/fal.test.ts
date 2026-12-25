import { describe, expect, it, vi } from "vitest";
import { FalProviderError, FalVideoProvider } from "./fal";
const config = { apiKey: "test-secret", modelId: "fal-ai/example/video" };
const urls = {
  request_id: "request-123",
  status_url: "https://queue.fal.run/fal-ai/example/requests/request-123/status",
  response_url: "https://queue.fal.run/fal-ai/example/requests/request-123",
  cancel_url: "https://queue.fal.run/fal-ai/example/requests/request-123/cancel"
};
describe("fal.ai video provider adapter", () => {
  it("submits to the queue with server-side authorization", async () => {
    const fetcher = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => Response.json(urls));
    const provider = new FalVideoProvider(config, fetcher);
    const result = await provider.submit({ prompt: "Product on a studio set" });
    expect(result.request_id).toBe("request-123");
    expect(fetcher).toHaveBeenCalledOnce();
    expect((fetcher.mock.calls[0][1] as RequestInit).headers).toEqual({ authorization: "Key test-secret", "content-type": "application/json" });
  });
  it("checks status and retrieves completed results", async () => {
    const fetcher = vi.fn((_url: RequestInfo | URL, _init?: RequestInit) => Promise.resolve(new Response()))
      .mockResolvedValueOnce(Response.json({ status: "IN_PROGRESS", queue_position: 2 }))
      .mockResolvedValueOnce(Response.json({ video: { url: "https://cdn.example/video.mp4" } }));
    const provider = new FalVideoProvider(config, fetcher);
    expect((await provider.status(urls.status_url)).queue_position).toBe(2);
    expect((await provider.result(urls.response_url)).video).toBeTruthy();
  });
  it("requests cancellation", async () => {
    const fetcher = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => new Response(null, { status: 200 }));
    await new FalVideoProvider(config, fetcher).cancel(urls.cancel_url);
    expect((fetcher.mock.calls[0][1] as RequestInit).method).toBe("POST");
  });
  it("rejects URLs outside fal's queue host", async () => {
    await expect(new FalVideoProvider(config, vi.fn()).status("https://attacker.example/x")).rejects.toBeInstanceOf(FalProviderError);
  });
  it("requires an API key and reviewed model ID", async () => {
    await expect(new FalVideoProvider({ apiKey: "secret" }, vi.fn()).submit({ prompt: "x" })).rejects.toThrow("model ID");
  });
  it("rejects non-object model input without calling the provider", async () => {
    const fetcher = vi.fn();
    await expect(new FalVideoProvider(config, fetcher).submit([] as unknown as Record<string, unknown>)).rejects.toThrow("input object");
    expect(fetcher).not.toHaveBeenCalled();
  });
});
