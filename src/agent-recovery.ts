import { validateMissionProgress, type MissionStepProgress } from "./mission-progress";

export type RecoveryDisposition = "ready" | "needs_review" | "completed" | "blocked";
export interface MissionRecoveryResult {
  disposition: RecoveryDisposition;
  progress: MissionStepProgress[];
  resumableStepIndex: number | null;
  requiresFreshApproval: boolean;
  reason: string;
}

/**
 * Reconcile a persisted mission snapshot after a worker restart.
 * In-progress work is never assumed complete and is never automatically replayed.
 */
export function recoverMissionProgress(
  progress: MissionStepProgress[],
  approvalStatus: "pending" | "approved" | "denied",
  approvalExpiresAt: string | null,
  now = new Date()
): MissionRecoveryResult {
  if (!Array.isArray(progress) || progress.length < 1 || progress.length > 20) {
    return { disposition: "blocked", progress: [], resumableStepIndex: null, requiresFreshApproval: true, reason: "Mission progress is missing or invalid." };
  }
  const validatedProgress = validateMissionProgress(progress, progress.length);
  if (!validatedProgress) {
    return { disposition: "blocked", progress: [], resumableStepIndex: null, requiresFreshApproval: true, reason: "Mission progress is malformed or out of order; inspect the mission before resuming." };
  }
  progress = validatedProgress;
  const completed = progress.every(step => step.state === "completed" || step.state === "skipped");
  if (completed) {
    return { disposition: "completed", progress: progress.map(step => ({ ...step })), resumableStepIndex: null, requiresFreshApproval: false, reason: "All mission steps are already complete." };
  }
  const interruptedIndex = progress.findIndex(step => step.state === "in_progress");
  const nextPendingIndex = progress.findIndex(step => step.state === "pending");
  const approvalValid = approvalStatus === "approved" &&
    (approvalExpiresAt === null || (Number.isFinite(Date.parse(approvalExpiresAt)) && Date.parse(approvalExpiresAt) > now.getTime()));

  if (interruptedIndex >= 0) {
    const reconciled = progress.map(step => ({ ...step }));
    reconciled[interruptedIndex] = {
      ...reconciled[interruptedIndex],
      state: "pending",
      note: "Interrupted before verified completion; inspect the external result before retrying."
    };
    return {
      disposition: "needs_review",
      progress: reconciled,
      resumableStepIndex: interruptedIndex,
      requiresFreshApproval: true,
      reason: "An in-progress step was interrupted. Verify whether its action took effect before approving any retry."
    };
  }
  if (approvalStatus === "denied") {
    return { disposition: "blocked", progress: progress.map(step => ({ ...step })), resumableStepIndex: null, requiresFreshApproval: true, reason: "Mission approval was denied." };
  }
  if (!approvalValid) {
    return { disposition: "blocked", progress: progress.map(step => ({ ...step })), resumableStepIndex: null, requiresFreshApproval: true, reason: "Approval is missing or expired; obtain fresh owner approval before resuming." };
  }
  return {
    disposition: "ready",
    progress: progress.map(step => ({ ...step })),
    resumableStepIndex: nextPendingIndex >= 0 ? nextPendingIndex : null,
    requiresFreshApproval: false,
    reason: "Mission can resume from the next pending step under the still-valid approval."
  };
}
