import { describe, expect, it } from "vitest";
import { routeQueuedCampaignVideoJob } from "./media-job-routing";
const models = [{ provider:"fal.ai" as const, modelId:"fal-ai/video", configured:true, enabled:true, available:true, operations:["text-to-video" as const], aspectRatios:["9:16" as const], resolutions:["720p" as const], maxDurationSeconds:10, estimateCostUsd:.5, qualityScore:80, speedScore:70 }];
describe("campaign video job routing", () => {
 it("routes queued generation jobs without dispatch", () => { const r=routeQueuedCampaignVideoJob({jobType:"generate_video",status:"queued",payload:{operation:"text-to-video",durationSeconds:5,aspectRatio:"9:16",resolution:"720p",idempotencyKey:"campaign:x"}},models); expect(r.eligible).toBe(true); expect(r.dispatchEnabled).toBe(false); expect(r.jobIdempotencyKey).toBe("campaign:x"); });
 it("refuses non-queued and malformed jobs", () => { expect(routeQueuedCampaignVideoJob({jobType:"generate_video",status:"leased",payload:{}},models).eligible).toBe(false); expect(routeQueuedCampaignVideoJob({jobType:"generate_video",status:"queued",payload:null},models).eligible).toBe(false); });
});
