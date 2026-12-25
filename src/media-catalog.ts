import type { Env } from "./types";
import type { ReviewedVideoModel } from "./media-routing";

export interface ProviderHealth {
  provider: "fal.ai" | "Runway" | "Replicate";
  configured: boolean;
  reachable: boolean;
  apiAuthenticated: boolean;
  available: boolean;
  checkedAt: string;
  reason: string;
}
export interface ReviewedCatalog {
  revision: string;
  models: Omit<ReviewedVideoModel, "configured" | "available">[];
}
const PROVIDER_NAMES = ["fal.ai", "Runway", "Replicate"] as const;
const OPERATIONS = ["text-to-video", "image-to-video", "video-to-video"] as const;
const RATIOS = ["9:16", "16:9", "1:1", "4:5", "custom"] as const;
const RESOLUTIONS = ["720p", "1080p", "4k"] as const;

export function parseReviewedModelCatalog(raw?: string): { ok: true; catalog: ReviewedCatalog } | { ok: false; error: string } {
  if (!raw?.trim()) return { ok: false, error: "MEDIA_MODEL_CATALOG_JSON is not configured." };
  if (raw.length > 64 * 1024) return { ok: false, error: "Model catalog exceeds the 64 KB limit." };
  let value: unknown;
  try { value = JSON.parse(raw); } catch { return { ok: false, error: "Model catalog must be valid JSON." }; }
  if (!value || typeof value !== "object" || Array.isArray(value)) return { ok: false, error: "Model catalog must be an object." };
  const obj = value as Record<string, unknown>;
  if (typeof obj.revision !== "string" || !/^[a-zA-Z0-9._-]{1,64}$/.test(obj.revision) || !Array.isArray(obj.models) || obj.models.length > 100) {
    return { ok: false, error: "Catalog requires a revision and at most 100 model profiles." };
  }
  const models: ReviewedCatalog["models"] = [];
  for (const item of obj.models) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return { ok: false, error: "Each model profile must be an object." };
    const m = item as Record<string, unknown>;
    if (!PROVIDER_NAMES.includes(m.provider as typeof PROVIDER_NAMES[number]) ||
      typeof m.modelId !== "string" || !m.modelId.trim() || m.modelId.length > 160 ||
      typeof m.enabled !== "boolean" ||
      !Array.isArray(m.operations) || !m.operations.length || m.operations.some(x => !OPERATIONS.includes(x as typeof OPERATIONS[number])) ||
      !Array.isArray(m.aspectRatios) || !m.aspectRatios.length || m.aspectRatios.some(x => !RATIOS.includes(x as typeof RATIOS[number])) ||
      !Array.isArray(m.resolutions) || !m.resolutions.length || m.resolutions.some(x => !RESOLUTIONS.includes(x as typeof RESOLUTIONS[number])) ||
      typeof m.maxDurationSeconds !== "number" || !Number.isFinite(m.maxDurationSeconds) || m.maxDurationSeconds <= 0 || m.maxDurationSeconds > 600) {
      return { ok: false, error: "A model profile has invalid provider, ID, enabled flag, capabilities, or duration." };
    }
    for (const key of ["estimateCostUsd", "qualityScore", "speedScore"] as const) {
      const v = m[key];
      if (v !== undefined && (typeof v !== "number" || !Number.isFinite(v) || (key === "estimateCostUsd" ? v < 0 : v < 1 || v > 100))) {
        return { ok: false, error: "A model profile contains an invalid cost or score." };
      }
    }
    models.push({
      provider: m.provider as ReviewedCatalog["models"][number]["provider"],
      modelId: m.modelId,
      enabled: m.enabled,
      operations: m.operations as ReviewedCatalog["models"][number]["operations"],
      aspectRatios: m.aspectRatios as ReviewedCatalog["models"][number]["aspectRatios"],
      resolutions: m.resolutions as ReviewedCatalog["models"][number]["resolutions"],
      maxDurationSeconds: m.maxDurationSeconds,
      ...(typeof m.estimateCostUsd === "number" ? { estimateCostUsd: m.estimateCostUsd } : {}),
      ...(typeof m.qualityScore === "number" ? { qualityScore: m.qualityScore } : {}),
      ...(typeof m.speedScore === "number" ? { speedScore: m.speedScore } : {})
    });
  }
  const unique = new Set(models.map(m => m.provider + ":" + m.modelId));
  if (unique.size !== models.length) return { ok: false, error: "Catalog contains duplicate provider/model IDs." };
  return { ok: true, catalog: { revision: obj.revision, models } };
}

async function check(url: string, headers: Record<string, string>): Promise<{ reachable: boolean; apiAuthenticated: boolean; reason: string }> {
  try {
    const response = await fetch(url, { method: "GET", headers, signal: AbortSignal.timeout(5000) });
    if (!response.ok) return { reachable: true, apiAuthenticated: false, reason: response.status === 401 || response.status === 403 ? "Provider rejected credentials or permissions." : "Provider API returned HTTP " + response.status + "." };
    const data = await response.json() as unknown;
    return { reachable: true, apiAuthenticated: Boolean(data && typeof data === "object"), reason: "Authenticated provider API responded." };
  } catch {
    return { reachable: false, apiAuthenticated: false, reason: "Provider API is unreachable or timed out." };
  }
}

export async function checkVideoProviderHealth(env: Env): Promise<ProviderHealth[]> {
  const checkedAt = new Date().toISOString();
  const results = await Promise.all([
    (async (): Promise<ProviderHealth> => {
      const configured = Boolean(env.FAL_API_KEY?.trim() && env.FAL_VIDEO_MODEL?.trim());
      if (!configured) return { provider: "fal.ai", configured, reachable: false, apiAuthenticated: false, available: false, checkedAt, reason: "fal.ai key or default model is not configured." };
      const result = await check("https://api.fal.ai/v1/models?limit=1", { authorization: "Key " + env.FAL_API_KEY });
      return { provider: "fal.ai", configured, ...result, available: result.reachable && result.apiAuthenticated, checkedAt, reason: result.reason };
    })(),
    (async (): Promise<ProviderHealth> => {
      const configured = Boolean(env.RUNWAY_API_KEY?.trim());
      if (!configured) return { provider: "Runway", configured, reachable: false, apiAuthenticated: false, available: false, checkedAt, reason: "Runway API key is not configured." };
      const result = await check("https://api.dev.runwayml.com/v1/model_catalog?includePrice=false", {
        authorization: "Bearer " + env.RUNWAY_API_KEY, "X-Runway-Version": "2024-11-06"
      });
      return { provider: "Runway", configured, ...result, available: result.reachable && result.apiAuthenticated, checkedAt, reason: result.reason };
    })(),
    (async (): Promise<ProviderHealth> => {
      const configured = Boolean(env.REPLICATE_API_TOKEN?.trim() && env.REPLICATE_VIDEO_MODEL?.trim());
      if (!configured) return { provider: "Replicate", configured, reachable: false, apiAuthenticated: false, available: false, checkedAt, reason: "Replicate token or owner/model identifier is not configured." };
      const model = env.REPLICATE_VIDEO_MODEL!.trim();
      if (!/^[a-z0-9_-]+\/[a-z0-9_-]+$/i.test(model)) return { provider: "Replicate", configured, reachable: false, apiAuthenticated: false, available: false, checkedAt, reason: "Replicate model identifier is invalid." };
      const result = await check("https://api.replicate.com/v1/models/" + model.split("/").map(encodeURIComponent).join("/"), {
        authorization: "Bearer " + env.REPLICATE_API_TOKEN
      });
      return { provider: "Replicate", configured, ...result, available: result.reachable && result.apiAuthenticated, checkedAt, reason: result.reason };
    })()
  ]);
  return results;
}

export function attachProviderHealth(
  models: ReviewedCatalog["models"], health: ProviderHealth[]
): Array<ReviewedVideoModel> {
  return models.map(model => {
    const state = health.find(item => item.provider === model.provider);
    return { ...model, configured: Boolean(state?.configured), available: Boolean(state?.available) };
  });
}
