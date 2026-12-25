/** Replicate predictions API adapter. Credentials remain server-side. */
export type ReplicateState = "starting" | "processing" | "succeeded" | "failed" | "canceled";
export interface ReplicatePrediction { id: string; status: ReplicateState; output?: unknown; error?: unknown; }
export interface ReplicateConfig { apiToken?: string; model?: string; version?: string; }
type Fetcher = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
export class ReplicateProviderError extends Error {
  constructor(message: string, readonly statusCode?: number) { super(message); this.name = "ReplicateProviderError"; }
}
const ORIGIN = "https://api.replicate.com";
const ID = /^[a-z0-9_-]{8,128}$/i;
const MODEL = /^[a-z0-9][a-z0-9_-]{0,63}\/[a-z0-9][a-z0-9_-]{0,63}$/i;
function config(c: ReplicateConfig): { token: string; model?: string; version?: string } {
  const token = c.apiToken?.trim();
  if (!token) throw new ReplicateProviderError("Replicate API token is not configured.");
  if (c.model && !MODEL.test(c.model)) throw new ReplicateProviderError("Invalid Replicate model identifier.");
  if (c.version && !/^[a-f0-9]{32,64}$/i.test(c.version)) throw new ReplicateProviderError("Invalid Replicate version identifier.");
  if (!c.model && !c.version) throw new ReplicateProviderError("Configure a reviewed Replicate model or version.");
  return { token, model: c.model, version: c.version };
}
async function read<T>(response: Response): Promise<T> {
  if (!response.ok) throw new ReplicateProviderError("Replicate request failed with HTTP " + response.status + ".", response.status);
  try { return await response.json() as T; } catch { throw new ReplicateProviderError("Replicate returned invalid JSON."); }
}
export class ReplicateVideoProvider {
  constructor(private readonly settings: ReplicateConfig, private readonly fetcher: Fetcher = fetch) {}
  async submit(input: Record<string, unknown>): Promise<{ id: string; status: ReplicateState }> {
    const c = config(this.settings);
    if (!input || typeof input !== "object" || Array.isArray(input)) throw new ReplicateProviderError("A model input object is required.");
    const endpoint = c.model ? "/v1/models/" + c.model + "/predictions" : "/v1/predictions";
    const body = c.model ? { input } : { version: c.version, input };
    const data = await read<{ id?: string; status?: ReplicateState }>(await this.fetcher(ORIGIN + endpoint, {
      method: "POST", headers: { authorization: "Bearer " + c.token, "content-type": "application/json" }, body: JSON.stringify(body)
    }));
    if (typeof data.id !== "string" || !ID.test(data.id) ||
        !["starting", "processing", "succeeded", "failed", "canceled"].includes(data.status || "")) {
      throw new ReplicateProviderError("Replicate response is missing a valid prediction ID or state.");
    }
    return { id: data.id, status: data.status as ReplicateState };
  }
  async status(predictionId: string): Promise<ReplicatePrediction> {
    const c = config(this.settings);
    if (!ID.test(predictionId)) throw new ReplicateProviderError("Invalid Replicate prediction ID.");
    const data = await read<ReplicatePrediction>(await this.fetcher(ORIGIN + "/v1/predictions/" + encodeURIComponent(predictionId), {
      headers: { authorization: "Bearer " + c.token }
    }));
    if (data.id !== predictionId || !["starting", "processing", "succeeded", "failed", "canceled"].includes(data.status)) {
      throw new ReplicateProviderError("Replicate returned an unknown prediction state.");
    }
    return { id: data.id, status: data.status,
      ...(data.output !== undefined ? { output: data.output } : {}),
      ...(data.error !== undefined ? { error: data.error } : {}) };
  }
  async cancel(predictionId: string): Promise<void> {
    const c = config(this.settings);
    if (!ID.test(predictionId)) throw new ReplicateProviderError("Invalid Replicate prediction ID.");
    const response = await this.fetcher(ORIGIN + "/v1/predictions/" + encodeURIComponent(predictionId) + "/cancel", {
      method: "POST", headers: { authorization: "Bearer " + c.token }
    });
    if (!response.ok && response.status !== 409 && response.status !== 404) {
      throw new ReplicateProviderError("Replicate cancellation failed with HTTP " + response.status + ".", response.status);
    }
  }
}
