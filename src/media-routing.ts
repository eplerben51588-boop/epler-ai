/**
 * EPLER AI provider selection planner.
 * Ranks reviewed provider/model profiles only; never submits paid work.
 */
export type VideoOperation = "text-to-video" | "image-to-video" | "video-to-video";
export type RoutingPreference = "balanced" | "quality" | "cost" | "fastest";
export type VideoResolution = "720p" | "1080p" | "4k";
export type VideoAspectRatio = "9:16" | "16:9" | "1:1" | "4:5" | "custom";
export interface VideoRequest {
  operation: VideoOperation; durationSeconds: number; aspectRatio: VideoAspectRatio; resolution: VideoResolution;
  preference?: RoutingPreference; allowedProviders?: string[]; maxEstimatedCostUsd?: number;
}
export interface ReviewedVideoModel {
  provider: "fal.ai" | "Runway" | "Replicate"; modelId: string; configured: boolean; enabled: boolean; available: boolean;
  operations: VideoOperation[]; aspectRatios: VideoAspectRatio[]; resolutions: VideoResolution[];
  maxDurationSeconds: number; estimateCostUsd?: number; qualityScore?: number; speedScore?: number;
}
export interface ProviderRouteCandidate {
  provider: ReviewedVideoModel["provider"]; modelId: string; estimatedCostUsd: number | null;
  qualityScore: number | null; speedScore: number | null; score: number; reasons: string[];
}
export interface ProviderRoutePlan {
  ok: boolean; dispatchEnabled: false; preference: RoutingPreference; candidates: ProviderRouteCandidate[];
  selected: ProviderRouteCandidate | null; rejected: Array<{ provider: string; modelId: string; reason: string }>; reason: string;
}
const PROVIDERS = new Set(["fal.ai", "Runway", "Replicate"]);
const finiteScore = (v: number | undefined): v is number =>
  typeof v === "number" && Number.isFinite(v) && v >= 1 && v <= 100;
export function planVideoProviderRoute(request: VideoRequest, models: ReviewedVideoModel[]): ProviderRoutePlan {
  const preference = request.preference || "balanced";
  const rejected: ProviderRoutePlan["rejected"] = [];
  const candidates: ProviderRouteCandidate[] = [];
  const fail = (reason: string): ProviderRoutePlan => ({
    ok: false, dispatchEnabled: false, preference, candidates, selected: null, rejected, reason
  });
  if (!Number.isFinite(request.durationSeconds) || request.durationSeconds <= 0 || request.durationSeconds > 600)
    return fail("Duration must be greater than 0 and no more than 600 seconds.");
  if (request.maxEstimatedCostUsd !== undefined &&
      (!Number.isFinite(request.maxEstimatedCostUsd) || request.maxEstimatedCostUsd < 0))
    return fail("Maximum estimated cost must be a non-negative finite amount.");

  for (const model of models) {
    let reason = "";
    if (!PROVIDERS.has(model.provider) || !model.modelId.trim()) reason = "Provider or model identifier is not recognized.";
    else if (!model.enabled) reason = "Model is disabled by the owner/operator.";
    else if (!model.configured) reason = "Provider credentials or model configuration are missing.";
    else if (!model.available) reason = "Provider or model is currently unavailable according to the latest health check.";
    else if (request.allowedProviders && !request.allowedProviders.includes(model.provider)) reason = "Provider is outside the request allowlist.";
    else if (!model.operations.includes(request.operation)) reason = "Model does not support the requested video operation.";
    else if (!model.aspectRatios.includes(request.aspectRatio)) reason = "Requested aspect ratio is not supported by this model profile.";
    else if (!model.resolutions.includes(request.resolution)) reason = "Requested resolution is not supported by this model profile.";
    else if (!Number.isFinite(model.maxDurationSeconds) || request.durationSeconds > model.maxDurationSeconds) reason = "Requested duration exceeds the reviewed model limit.";
    else if (request.maxEstimatedCostUsd !== undefined &&
      (typeof model.estimateCostUsd !== "number" || !Number.isFinite(model.estimateCostUsd)))
      reason = "Cost is unknown; a budget ceiling requires a verified estimate.";
    else if (request.maxEstimatedCostUsd !== undefined && model.estimateCostUsd! > request.maxEstimatedCostUsd)
      reason = "Estimated cost exceeds the approved ceiling.";
    else if (model.estimateCostUsd !== undefined && (!Number.isFinite(model.estimateCostUsd) || model.estimateCostUsd < 0))
      reason = "Model cost estimate is invalid.";
    if (reason) { rejected.push({ provider: model.provider, modelId: model.modelId, reason }); continue; }
    const quality = finiteScore(model.qualityScore) ? model.qualityScore : null;
    const speed = finiteScore(model.speedScore) ? model.speedScore : null;
    const cost = typeof model.estimateCostUsd === "number" ? model.estimateCostUsd : null;
    const reasons = ["Reviewed profile supports the requested operation, format, and duration."];
    if (cost === null) reasons.push("No verified price estimate is available.");
    if (quality === null) reasons.push("Quality score is unknown.");
    if (speed === null) reasons.push("Speed score is unknown.");
    candidates.push({ provider: model.provider, modelId: model.modelId, estimatedCostUsd: cost,
      qualityScore: quality, speedScore: speed, score: 0, reasons });
  }
  const costs = candidates.map(c => c.estimatedCostUsd).filter((v): v is number => v !== null);
  const minCost = costs.length ? Math.min(...costs) : 0, maxCost = costs.length ? Math.max(...costs) : 0;
  for (const c of candidates) {
    const cost = c.estimatedCostUsd === null ? 0.5 : maxCost === minCost ? 1 : 1 - (c.estimatedCostUsd - minCost) / (maxCost - minCost);
    const quality = c.qualityScore === null ? 0.5 : c.qualityScore / 100;
    const speed = c.speedScore === null ? 0.5 : c.speedScore / 100;
    const score = preference === "quality" ? quality * .8 + cost * .1 + speed * .1
      : preference === "cost" ? cost * .8 + quality * .1 + speed * .1
      : preference === "fastest" ? speed * .8 + quality * .1 + cost * .1
      : quality * .4 + cost * .35 + speed * .25;
    c.score = Math.round(score * 1000) / 1000;
  }
  candidates.sort((a,b) => b.score-a.score ||
    (a.estimatedCostUsd ?? Number.POSITIVE_INFINITY)-(b.estimatedCostUsd ?? Number.POSITIVE_INFINITY) ||
    a.provider.localeCompare(b.provider));
  return { ok: candidates.length > 0, dispatchEnabled: false, preference, candidates, selected: candidates[0] || null,
    rejected, reason: candidates.length
      ? "Best eligible model ranked. Recommendation only; generation dispatch remains disabled."
      : "No configured, enabled model satisfies every request constraint." };
}
