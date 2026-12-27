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

/**
 * Bind an approval to the exact JSON scope supplied by the caller.
 * Callers must include the owner, mission ID, plan version/content, and approval
 * limits in scope. A changed scope produces a different digest.
 */
function canonicalizeApprovalScope(value: unknown): string | null {
  const seen = new Set<object>();
  const visit = (item: unknown): unknown | null => {
    if (item === null || typeof item === "string" || typeof item === "boolean") return item;
    if (typeof item === "number") return Number.isFinite(item) ? item : null;
    if (typeof item !== "object") return null;
    if (seen.has(item)) return null;
    seen.add(item);
    if (Array.isArray(item)) {
      const values: unknown[] = [];
      for (const entry of item) {
        const normalized = visit(entry);
        if (normalized === null && entry !== null) return null;
        values.push(normalized);
      }
      seen.delete(item);
      return values;
    }
    const prototype = Object.getPrototypeOf(item);
    if (prototype !== Object.prototype && prototype !== null) return null;
    const result: Record<string, unknown> = {};
    for (const key of Object.keys(item as Record<string, unknown>).sort()) {
      const entry = (item as Record<string, unknown>)[key];
      const normalized = visit(entry);
      if (normalized === null && entry !== null) return null;
      result[key] = normalized;
    }
    seen.delete(item);
    return result;
  };
  const normalized = visit(value);
  if (normalized === null || !normalized || typeof normalized !== "object" || Array.isArray(normalized)) return null;
  return JSON.stringify(normalized);
}

/** Returns null for malformed scopes; never treats an invalid scope as approved. */
export async function hashMissionApprovalScope(scope: unknown): Promise<string | null> {
  const canonical = canonicalizeApprovalScope(scope);
  if (canonical === null) return null;
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical)));
  return [...digest].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

/** Compare a stored approval digest with the current exact scope. */
export async function matchesMissionApprovalScope(expectedDigest: unknown, currentScope: unknown): Promise<boolean> {
  if (typeof expectedDigest !== "string" || !/^[a-f0-9]{64}$/.test(expectedDigest)) return false;
  const currentDigest = await hashMissionApprovalScope(currentScope);
  return currentDigest !== null && currentDigest === expectedDigest;
}
