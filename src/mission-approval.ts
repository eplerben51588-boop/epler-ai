export type MissionApprovalDecision = "approved" | "denied";

/** Accept only an explicit owner decision; malformed or implicit values fail closed. */
export function parseMissionApprovalDecision(value: unknown): MissionApprovalDecision | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const decision = (value as Record<string, unknown>).decision;
  return decision === "approved" || decision === "denied" ? decision : null;
}

/** A saved plan can receive one decision while it is still a draft and pending. */
export function canDecideMissionApproval(status: unknown, approvalStatus: unknown): boolean {
  return status === "draft" && approvalStatus === "pending";
}
