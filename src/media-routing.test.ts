import { describe, expect, it } from "vitest";
import { planVideoProviderRoute, type ReviewedVideoModel, type VideoRequest } from "./media-routing";
const models: ReviewedVideoModel[] = [
 { provider:"fal.ai", modelId:"fal-ai/reviewed-video", configured:true, enabled:true, available:true, operations:["text-to-video","image-to-video"], aspectRatios:["9:16","16:9"], resolutions:["720p","1080p"], maxDurationSeconds:20, estimateCostUsd:.8, qualityScore:82, speedScore:75 },
 { provider:"Runway", modelId:"gen4_turbo", configured:true, enabled:true, available:true, operations:["text-to-video","image-to-video","video-to-video"], aspectRatios:["9:16","16:9","1:1"], resolutions:["720p","1080p"], maxDurationSeconds:10, estimateCostUsd:1.2, qualityScore:94, speedScore:80 },
 { provider:"Replicate", modelId:"owner/reviewed-model", configured:true, enabled:true, available:true, operations:["text-to-video"], aspectRatios:["9:16","16:9"], resolutions:["720p"], maxDurationSeconds:30, estimateCostUsd:.25, qualityScore:75, speedScore:60 }
];
const request: VideoRequest = { operation:"text-to-video", durationSeconds:8, aspectRatio:"9:16", resolution:"720p" };
describe("video provider routing planner", () => {
 it("ranks alternatives without enabling dispatch", () => { const r=planVideoProviderRoute(request,models); expect(r.ok).toBe(true); expect(r.candidates).toHaveLength(3); expect(r.selected).toBe(r.candidates[0]); expect(r.dispatchEnabled).toBe(false); });
 it("prefers cheapest model for cost priority", () => { expect(planVideoProviderRoute({...request,preference:"cost"},models).selected?.provider).toBe("Replicate"); });
 it("prefers highest reviewed quality score", () => { expect(planVideoProviderRoute({...request,preference:"quality"},models).selected?.provider).toBe("Runway"); });
 it("rejects duration and budget violations", () => { const r=planVideoProviderRoute({...request,durationSeconds:15,maxEstimatedCostUsd:.9},models); expect(r.candidates.map(c=>c.provider).sort()).toEqual(["Replicate","fal.ai"].sort()); });
 it("rejects unknown price under a budget ceiling", () => { const r=planVideoProviderRoute({...request,maxEstimatedCostUsd:2},[{...models[0],estimateCostUsd:undefined}]); expect(r.ok).toBe(false); expect(r.rejected[0].reason).toMatch(/Cost is unknown/); });
 it("rejects unconfigured and unavailable providers", () => { expect(planVideoProviderRoute(request,models.map(m=>({...m,configured:false}))).ok).toBe(false); expect(planVideoProviderRoute(request,models.map(m=>({...m,available:false}))).ok).toBe(false); });
 it("respects explicit provider allowlists", () => { expect(planVideoProviderRoute({...request,allowedProviders:["Runway"]},models).candidates.map(c=>c.provider)).toEqual(["Runway"]); });
 it("rejects invalid duration and budget", () => { expect(planVideoProviderRoute({...request,durationSeconds:0},models).ok).toBe(false); expect(planVideoProviderRoute({...request,maxEstimatedCostUsd:-1},models).ok).toBe(false); });
});
