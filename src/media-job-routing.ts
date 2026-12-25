import { planVideoProviderRoute, type ReviewedVideoModel, type VideoRequest, type ProviderRoutePlan } from "./media-routing";
import type { CampaignJobRecord } from "./campaign-jobs";

export interface QueuedVideoJob {
  jobType: "generate_video";
  status: CampaignJobRecord["status"];
  payload: unknown;
}
export interface CampaignVideoRoute {
  eligible: boolean;
  dispatchEnabled: false;
  route: ProviderRoutePlan;
  jobIdempotencyKey?: string;
  reason: string;
}

/** Route a queued generation job without claiming, mutating, or dispatching it. */
export function routeQueuedCampaignVideoJob(
  job: QueuedVideoJob,
  models: ReviewedVideoModel[]
): CampaignVideoRoute {
  if (job.jobType !== "generate_video" || job.status !== "queued") {
    const empty = planVideoProviderRoute({ operation: "text-to-video", durationSeconds: 1, aspectRatio: "9:16", resolution: "720p" }, []);
    return { eligible: false, dispatchEnabled: false, route: empty, reason: "Only queued generate_video jobs can be evaluated." };
  }
  if (!job.payload || typeof job.payload !== "object" || Array.isArray(job.payload)) {
    const empty = planVideoProviderRoute({ operation: "text-to-video", durationSeconds: 1, aspectRatio: "9:16", resolution: "720p" }, []);
    return { eligible: false, dispatchEnabled: false, route: empty, reason: "Queued job payload is invalid." };
  }
  const p = job.payload as Record<string, unknown>;
  const request: VideoRequest = {
    operation: p.operation as VideoRequest["operation"],
    durationSeconds: p.durationSeconds as number,
    aspectRatio: p.aspectRatio as VideoRequest["aspectRatio"],
    resolution: p.resolution as VideoRequest["resolution"],
    ...(typeof p.preference === "string" ? { preference: p.preference as VideoRequest["preference"] } : {}),
    ...(Array.isArray(p.allowedProviders) ? { allowedProviders: p.allowedProviders.filter((x): x is string => typeof x === "string") } : {}),
    ...(typeof p.maxEstimatedCostUsd === "number" ? { maxEstimatedCostUsd: p.maxEstimatedCostUsd } : {})
  };
  const route = planVideoProviderRoute(request, models);
  return { eligible: route.ok, dispatchEnabled: false, route,
    ...(typeof p.idempotencyKey === "string" ? { jobIdempotencyKey: p.idempotencyKey } : {}),
    reason: route.ok ? "Queued job has an eligible provider recommendation; dispatch remains disabled pending approval and durable consumer checks."
      : route.reason };
}

import { validateCampaignApproval, type CampaignApproval, type CampaignApprovalPlan, type AuthorizedSocialAccount } from "./campaign-approval";

export async function authorizeQueuedCampaignVideoJob(input: {
  job: QueuedVideoJob;
  models: ReviewedVideoModel[];
  ownerId: string;
  actorId: string;
  plan: CampaignApprovalPlan;
  approval: CampaignApproval;
  accounts: AuthorizedSocialAccount[];
  now?: number;
}): Promise<CampaignVideoRoute & { approvalValid: boolean }> {
  const approval = await validateCampaignApproval({
    ownerId: input.ownerId, actorId: input.actorId, plan: input.plan,
    approval: input.approval, accounts: input.accounts, now: input.now
  });
  const route = routeQueuedCampaignVideoJob(input.job, input.models);
  if (!approval.ok) return { ...route, eligible: false, approvalValid: false, reason: approval.reason };
  return { ...route, approvalValid: true,
    eligible: route.eligible,
    reason: route.reason };
}
