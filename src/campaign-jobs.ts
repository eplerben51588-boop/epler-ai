export type CampaignJobStatus = "queued" | "leased" | "retry_wait" | "succeeded" | "failed" | "cancelled";

export interface CampaignJobRecord {
  status: CampaignJobStatus;
  attemptCount: number;
  maxAttempts: number;
  availableAt: number;
  leaseUntil?: number;
  cancellationRequested?: boolean;
  lastErrorCode?: string;
}

export type CampaignJobEvent =
  | { type: "claim"; now: number; leaseMs: number }
  | { type: "renew"; now: number; leaseMs: number }
  | { type: "succeed"; now: number }
  | { type: "retryable-failure"; now: number; retryDelayMs: number; errorCode: string }
  | { type: "permanent-failure"; now: number; errorCode: string }
  | { type: "cancel" };

export type CampaignJobTransition =
  | { ok: true; record: CampaignJobRecord }
  | { ok: false; error: string };

const MAX_LEASE_MS = 15 * 60 * 1000;
const MAX_RETRY_DELAY_MS = 24 * 60 * 60 * 1000;

function validTime(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0;
}

/**
 * Pure state transition used by queue consumers. Persistence must use a
 * conditional update/CAS so two workers cannot claim the same due job.
 */
export function transitionCampaignJob(
  current: CampaignJobRecord,
  event: CampaignJobEvent
): CampaignJobTransition {
  if (!current || typeof current !== "object" || Array.isArray(current) ||
      !event || typeof event !== "object" || Array.isArray(event)) {
    return { ok: false, error: "Campaign job record or event is malformed." };
  }
  const statuses = ["queued", "leased", "retry_wait", "succeeded", "failed", "cancelled"];
  if (!statuses.includes(current.status) ||
      !Number.isSafeInteger(current.attemptCount) || current.attemptCount < 0 ||
      !Number.isSafeInteger(current.maxAttempts) || current.maxAttempts < 1 ||
      current.attemptCount > current.maxAttempts || !validTime(current.availableAt) ||
      (current.status === "leased"
        ? typeof current.leaseUntil !== "number" || !validTime(current.leaseUntil)
        : current.leaseUntil !== undefined) ||
      (current.cancellationRequested !== undefined && typeof current.cancellationRequested !== "boolean") ||
      (current.lastErrorCode !== undefined &&
        (typeof current.lastErrorCode !== "string" || !current.lastErrorCode.trim() || current.lastErrorCode.length > 100))) {
    return { ok: false, error: "Campaign job record has invalid status, counters, or timestamps." };
  }
  const next = { ...current };

  switch (event.type) {
    case "claim": {
      if (!validTime(event.now) || !Number.isInteger(event.leaseMs) || event.leaseMs < 1 || event.leaseMs > MAX_LEASE_MS ||
          !validTime(event.now + event.leaseMs)) {
        return { ok: false, error: "Claim requires a valid time and a lease from 1 ms to 15 minutes." };
      }
      const due = (current.status === "queued" || current.status === "retry_wait") && current.availableAt <= event.now;
      const expiredLease = current.status === "leased" && typeof current.leaseUntil === "number" && current.leaseUntil <= event.now;
      if (!due && !expiredLease) return { ok: false, error: "Job is not due or its lease is still active." };
      if (current.cancellationRequested) {
        if (expiredLease) {
          next.status = "cancelled";
          next.leaseUntil = undefined;
          return { ok: true, record: next };
        }
        return { ok: false, error: "Cancellation has been requested." };
      }
      if (current.attemptCount >= current.maxAttempts) {
        next.status = "failed";
        next.leaseUntil = undefined;
        return { ok: true, record: next };
      }
      next.status = "leased";
      next.attemptCount += 1;
      next.leaseUntil = event.now + event.leaseMs;
      break;
    }
    case "renew":
      if (current.status !== "leased" || !validTime(event.now) || !Number.isInteger(event.leaseMs) ||
          event.leaseMs < 1 || event.leaseMs > MAX_LEASE_MS || !validTime(event.now + event.leaseMs) ||
          current.leaseUntil === undefined || current.leaseUntil <= event.now || current.cancellationRequested) {
        return { ok: false, error: "Only an active lease can be renewed." };
      }
      next.leaseUntil = event.now + event.leaseMs;
      break;
    case "succeed":
      if (current.status !== "leased" || !validTime(event.now) || current.cancellationRequested ||
          current.leaseUntil === undefined || current.leaseUntil <= event.now) {
        return { ok: false, error: "Only a worker holding an unexpired lease can complete this job." };
      }
      next.status = "succeeded";
      next.leaseUntil = undefined;
      break;
    case "retryable-failure":
      if (current.status !== "leased" || !validTime(event.now) || current.leaseUntil === undefined ||
          current.leaseUntil <= event.now || !Number.isInteger(event.retryDelayMs) ||
          event.retryDelayMs < 0 || event.retryDelayMs > MAX_RETRY_DELAY_MS ||
          !validTime(event.now + event.retryDelayMs) || typeof event.errorCode !== "string" || !event.errorCode.trim()) {
        return { ok: false, error: "Retryable failure requires an active job, bounded delay, and error code." };
      }
      next.lastErrorCode = event.errorCode.slice(0, 100);
      next.leaseUntil = undefined;
      if (current.cancellationRequested || current.attemptCount >= current.maxAttempts) {
        next.status = current.cancellationRequested ? "cancelled" : "failed";
      } else {
        next.status = "retry_wait";
        next.availableAt = event.now + event.retryDelayMs;
      }
      break;
    case "permanent-failure":
      if (current.status !== "leased" || !validTime(event.now) || current.leaseUntil === undefined ||
          current.leaseUntil <= event.now || typeof event.errorCode !== "string" || !event.errorCode.trim()) {
        return { ok: false, error: "Only a leased job can be permanently failed with an error code." };
      }
      next.status = current.cancellationRequested ? "cancelled" : "failed";
      next.lastErrorCode = event.errorCode.slice(0, 100);
      next.leaseUntil = undefined;
      break;
    case "cancel":
      if (["succeeded", "failed", "cancelled"].includes(current.status)) {
        return { ok: false, error: "A completed job cannot be cancelled." };
      }
      if (current.status === "leased") {
        next.cancellationRequested = true;
      } else {
        next.status = "cancelled";
      }
      break;
    default:
      return { ok: false, error: "Unsupported campaign job event." };
  }
  return { ok: true, record: next };
}

export function campaignJobIdempotencyKey(
  campaignId: string,
  dayNumber: number,
  videoNumber: number,
  platform: string,
  task: "generate" | "publish"
): string {
  if (typeof campaignId !== "string" || !campaignId.trim() || campaignId.length > 128 ||
      /[\u0000-\u001f\u007f:]/.test(campaignId) ||
      !Number.isSafeInteger(dayNumber) || dayNumber < 1 ||
      !Number.isSafeInteger(videoNumber) || videoNumber < 1 || videoNumber > 3 ||
      typeof platform !== "string" || !/^[a-z][a-z0-9_-]{1,31}$/.test(platform) ||
      (task !== "generate" && task !== "publish")) {
    throw new Error("Invalid campaign job identity.");
  }
  return ["campaign", campaignId, "day", dayNumber, "video", videoNumber, platform, task].join(":");
}
