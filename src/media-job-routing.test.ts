import { describe, expect, it } from "vitest";
import { routeQueuedCampaignVideoJob } from "./media-job-routing";
const models = [{ provider:"fal.ai" as const, modelId:"fal-ai/video", configured:true, enabled:true, available:true, operations:["text-to-video" as const], aspectRatios:["9:16" as const], resolutions:["720p" as const], maxDurationSeconds:10, estimateCostUsd:.5, qualityScore:80, speedScore:70 }];
describe("campaign video job routing", () => {
 it("routes queued generation jobs without dispatch", () => { const r=routeQueuedCampaignVideoJob({jobType:"generate_video",status:"queued",payload:{operation:"text-to-video",durationSeconds:5,aspectRatio:"9:16",resolution:"720p",idempotencyKey:"campaign:x"}},models); expect(r.eligible).toBe(true); expect(r.dispatchEnabled).toBe(false); expect(r.jobIdempotencyKey).toBe("campaign:x"); });
 it("refuses non-queued and malformed jobs", () => { expect(routeQueuedCampaignVideoJob({jobType:"generate_video",status:"leased",payload:{}},models).eligible).toBe(false); expect(routeQueuedCampaignVideoJob({jobType:"generate_video",status:"queued",payload:null},models).eligible).toBe(false); });
});

import { authorizeQueuedCampaignVideoJob } from "./media-job-routing";
import { canonicalCampaignApprovalSnapshot, digestCampaignApprovalSnapshot, type CampaignApprovalPlan, type AuthorizedSocialAccount } from "./campaign-approval";
const approvedPlan: CampaignApprovalPlan = {campaignId:"c1",revision:"1",startDate:"2027-01-01",endDateInclusive:"2027-01-01",timeZone:"Asia/Manila",niche:"general",videosPerDay:3,totalVideos:3,postingTimes:["09:00","14:00","19:00"],platforms:["facebook"],accounts:[{platform:"facebook",accountId:"page-1"}],provider:"fal.ai",modelId:"fal-ai/video",catalogRevision:"cat-1",estimatedCostUsd:1,maxSpendUsd:2};
const approvedAccounts: AuthorizedSocialAccount[] = [{platform:"facebook",accountId:"page-1",ownerId:"owner-1",active:true,grantedScopes:["pages_manage_posts"]}];
describe("campaign dispatch approval gate",()=>{
 it("does not mark a queued job eligible without an approved exact snapshot",async()=>{
  const snapshot=canonicalCampaignApprovalSnapshot(approvedPlan);
  const approval={ownerId:"owner-1",planSnapshot:snapshot,planDigest:await digestCampaignApprovalSnapshot(snapshot),status:"approved" as const,approvedAt:"2027-01-01T00:00:00.000Z",approvedBy:"owner-1",expiresAt:"2027-02-01T00:00:00.000Z"};
  const result=await authorizeQueuedCampaignVideoJob({job:{jobType:"generate_video",status:"queued",payload:{operation:"text-to-video",durationSeconds:5,aspectRatio:"9:16",resolution:"720p"}},models,ownerId:"owner-1",actorId:"owner-1",plan:approvedPlan,approval,accounts:approvedAccounts,now:Date.parse("2027-01-02")});
  expect(result.approvalValid).toBe(true); expect(result.eligible).toBe(true); expect(result.dispatchEnabled).toBe(false);
  const changed=await authorizeQueuedCampaignVideoJob({job:{jobType:"generate_video",status:"queued",payload:{operation:"text-to-video",durationSeconds:5,aspectRatio:"9:16",resolution:"720p"}},models,ownerId:"owner-1",actorId:"owner-1",plan:{...approvedPlan,maxSpendUsd:3},approval,accounts:approvedAccounts,now:Date.parse("2027-01-02")});
  expect(changed.approvalValid).toBe(false); expect(changed.eligible).toBe(false);
 });
});
