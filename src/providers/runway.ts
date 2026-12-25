/** Runway API adapter. All credentials remain server-side. */
export type RunwayTaskState = "PENDING" | "THROTTLED" | "RUNNING" | "SUCCEEDED" | "FAILED" | "CANCELED";
export interface RunwayTask { id: string; status: RunwayTaskState; output?: unknown; failure?: string; failureCode?: string; }
export interface RunwayConfig { apiKey?: string; apiVersion?: string; }
type Fetcher = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
export class RunwayProviderError extends Error {
  constructor(message: string, readonly statusCode?: number) { super(message); this.name = "RunwayProviderError"; }
}
const ORIGIN = "https://api.dev.runwayml.com";
const TASK_ID = /^[a-zA-Z0-9_-]{8,128}$/;
function key(config: RunwayConfig): { apiKey: string; apiVersion: string } {
  const apiKey = config.apiKey?.trim();
  const apiVersion = config.apiVersion?.trim() || "2024-11-06";
  if (!apiKey) throw new RunwayProviderError("Runway API key is not configured.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(apiVersion)) throw new RunwayProviderError("Invalid Runway API version.");
  return { apiKey, apiVersion };
}
async function read<T>(response: Response): Promise<T> {
  if (!response.ok) throw new RunwayProviderError("Runway request failed with HTTP " + response.status + ".", response.status);
  try { return await response.json() as T; } catch { throw new RunwayProviderError("Runway returned invalid JSON."); }
}
export class RunwayVideoProvider {
  constructor(private readonly config: RunwayConfig, private readonly fetcher: Fetcher = fetch) {}
  private headers(apiKey: string, apiVersion: string, json = false): Record<string, string> {
    return { authorization: "Bearer " + apiKey, "X-Runway-Version": apiVersion, ...(json ? { "content-type": "application/json" } : {}) };
  }
  async submit(kind: "text_to_video" | "image_to_video" | "video_to_video", input: Record<string, unknown>): Promise<{ id: string }> {
    const { apiKey, apiVersion } = key(this.config);
    if (!input || typeof input !== "object" || Array.isArray(input)) throw new RunwayProviderError("A model input object is required.");
    const data = await read<{ id?: string }>(await this.fetcher(ORIGIN + "/v1/" + kind, {
      method: "POST", headers: this.headers(apiKey, apiVersion, true), body: JSON.stringify(input)
    }));
    if (typeof data.id !== "string" || !TASK_ID.test(data.id)) throw new RunwayProviderError("Runway response is missing a valid task ID.");
    return { id: data.id };
  }
  async status(taskId: string): Promise<RunwayTask> {
    const { apiKey, apiVersion } = key(this.config);
    if (!TASK_ID.test(taskId)) throw new RunwayProviderError("Invalid Runway task ID.");
    const data = await read<RunwayTask>(await this.fetcher(ORIGIN + "/v1/tasks/" + encodeURIComponent(taskId), {
      headers: this.headers(apiKey, apiVersion)
    }));
    const states: RunwayTaskState[] = ["PENDING", "THROTTLED", "RUNNING", "SUCCEEDED", "FAILED", "CANCELED"];
    if (data.id !== taskId || !states.includes(data.status)) throw new RunwayProviderError("Runway returned an unknown task state.");
    return { id: data.id, status: data.status,
      ...(data.output !== undefined ? { output: data.output } : {}),
      ...(typeof data.failure === "string" ? { failure: data.failure.slice(0, 500) } : {}),
      ...(typeof data.failureCode === "string" ? { failureCode: data.failureCode.slice(0, 100) } : {}) };
  }
  async cancel(taskId: string): Promise<void> {
    const { apiKey, apiVersion } = key(this.config);
    if (!TASK_ID.test(taskId)) throw new RunwayProviderError("Invalid Runway task ID.");
    const response = await this.fetcher(ORIGIN + "/v1/tasks/" + encodeURIComponent(taskId), {
      method: "DELETE", headers: this.headers(apiKey, apiVersion)
    });
    if (!response.ok && response.status !== 404) throw new RunwayProviderError("Runway cancellation failed with HTTP " + response.status + ".", response.status);
  }
}
