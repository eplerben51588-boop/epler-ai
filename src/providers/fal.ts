/**
 * Server-side fal.ai queue adapter. Credentials never leave the Worker.
 * Model-specific input schemas are validated by the selected model adapter.
 */
export type FalQueueState = "IN_QUEUE" | "IN_PROGRESS" | "COMPLETED";
export interface FalSubmission { request_id: string; status_url: string; response_url: string; cancel_url: string; queue_position?: number; }
export interface FalStatus { status: FalQueueState; queue_position?: number; error?: string; error_type?: string; }
export interface FalVideoConfig { apiKey?: string; modelId?: string; }
type Fetcher = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

export class FalProviderError extends Error {
  constructor(message: string, readonly statusCode?: number) { super(message); this.name = "FalProviderError"; }
}
const QUEUE_ORIGIN = "https://queue.fal.run";
const MODEL_ID_PATTERN = /^[a-z0-9][a-z0-9._-]*(?:\/[a-z0-9][a-z0-9._-]*){1,5}$/i;

function requireConfiguration(config: FalVideoConfig): { apiKey: string; modelId: string } {
  const apiKey = config.apiKey?.trim();
  const modelId = config.modelId?.trim();
  if (!apiKey) throw new FalProviderError("fal.ai API key is not configured.");
  if (!modelId || !MODEL_ID_PATTERN.test(modelId)) throw new FalProviderError("A valid fal.ai video model ID is not configured.");
  return { apiKey, modelId };
}
function trustedQueueUrl(value: string): string {
  let url: URL;
  try { url = new URL(value); } catch { throw new FalProviderError("fal.ai returned an invalid queue URL."); }
  if (url.protocol !== "https:" || url.hostname !== "queue.fal.run" || url.port || url.username || url.password || url.hash) {
    throw new FalProviderError("fal.ai returned an untrusted queue URL.");
  }
  return url.toString();
}
async function parseResponse<T>(response: Response): Promise<T> {
  if (!response.ok) throw new FalProviderError("fal.ai request failed with HTTP " + response.status + ".", response.status);
  try { return await response.json() as T; } catch { throw new FalProviderError("fal.ai returned an invalid JSON response."); }
}

export class FalVideoProvider {
  constructor(private readonly config: FalVideoConfig, private readonly fetcher: Fetcher = fetch) {}

  async submit(input: Record<string, unknown>): Promise<FalSubmission> {
    const { apiKey, modelId } = requireConfiguration(this.config);
    if (!input || typeof input !== "object" || Array.isArray(input)) throw new FalProviderError("A model input object is required.");
    const response = await this.fetcher(QUEUE_ORIGIN + "/" + modelId, {
      method: "POST", headers: { authorization: "Key " + apiKey, "content-type": "application/json" }, body: JSON.stringify(input)
    });
    const data = await parseResponse<Partial<FalSubmission>>(response);
    if (typeof data.request_id !== "string" || !data.request_id || typeof data.status_url !== "string" ||
        typeof data.response_url !== "string" || typeof data.cancel_url !== "string") {
      throw new FalProviderError("fal.ai submission response is missing queue identifiers.");
    }
    return {
      request_id: data.request_id, status_url: trustedQueueUrl(data.status_url),
      response_url: trustedQueueUrl(data.response_url), cancel_url: trustedQueueUrl(data.cancel_url),
      ...(Number.isInteger(data.queue_position) ? { queue_position: data.queue_position } : {})
    };
  }

  async status(statusUrl: string): Promise<FalStatus> {
    const { apiKey } = requireConfiguration(this.config);
    const data = await parseResponse<Partial<FalStatus>>(await this.fetcher(trustedQueueUrl(statusUrl), { headers: { authorization: "Key " + apiKey } }));
    if (data.status !== "IN_QUEUE" && data.status !== "IN_PROGRESS" && data.status !== "COMPLETED") {
      throw new FalProviderError("fal.ai returned an unknown queue status.");
    }
    return {
      status: data.status,
      ...(Number.isInteger(data.queue_position) ? { queue_position: data.queue_position } : {}),
      ...(typeof data.error === "string" ? { error: data.error.slice(0, 500) } : {}),
      ...(typeof data.error_type === "string" ? { error_type: data.error_type.slice(0, 100) } : {})
    };
  }

  async result(responseUrl: string): Promise<Record<string, unknown>> {
    const { apiKey } = requireConfiguration(this.config);
    const data = await parseResponse<unknown>(await this.fetcher(trustedQueueUrl(responseUrl), { headers: { authorization: "Key " + apiKey } }));
    if (!data || typeof data !== "object" || Array.isArray(data)) throw new FalProviderError("fal.ai returned an invalid result object.");
    return data as Record<string, unknown>;
  }

  async cancel(cancelUrl: string): Promise<void> {
    const { apiKey } = requireConfiguration(this.config);
    const response = await this.fetcher(trustedQueueUrl(cancelUrl), { method: "POST", headers: { authorization: "Key " + apiKey } });
    if (!response.ok && response.status !== 400 && response.status !== 404) {
      throw new FalProviderError("fal.ai cancellation request failed with HTTP " + response.status + ".", response.status);
    }
  }
}
