import { validateMissionProgress, type MissionStepProgress, type MissionStepState } from "./mission-progress";

export interface MissionActionPayload {
  stepIndex: number;
  state: Exclude<MissionStepState, "pending">;
  note?: string;
}

export function parseMissionActionPayload(input: unknown, stepCount: number): MissionActionPayload | null {
  if (!input || typeof input !== "object" || Array.isArray(input) || stepCount < 1 || stepCount > 20) return null;
  const row = input as Record<string, unknown>;
  if (!Number.isInteger(row.stepIndex) || (row.stepIndex as number) < 0 || (row.stepIndex as number) >= stepCount) return null;
  if (row.state !== "in_progress" && row.state !== "completed" && row.state !== "skipped") return null;
  if (row.note !== undefined && (typeof row.note !== "string" || row.note.length > 500)) return null;
  return { stepIndex:row.stepIndex as number, state:row.state, ...(typeof row.note === "string" && row.note.trim() ? { note:row.note.trim() } : {}) };
}

export function applyMissionAction(
  stepCount: number,
  current: MissionStepProgress[] | null,
  action: MissionActionPayload
): MissionStepProgress[] | null {
  if (stepCount < 1 || stepCount > 20 || action.stepIndex < 0 || action.stepIndex >= stepCount) return null;
  const progress = current === null
    ? Array.from({ length:stepCount }, (_,index) => ({ index, state:"pending" as const }))
    : validateMissionProgress(current, stepCount);
  if (!progress) return null;

  const previousState = progress[action.stepIndex].state;
  // Completed and skipped steps are terminal: never rewrite their history.
  if (previousState === "completed" || previousState === "skipped") return null;
  // A running step may only remain running or reach a terminal state.
  if (previousState === "in_progress" && action.state === "in_progress") {
    return progress;
  }

  progress[action.stepIndex] = {
    index:action.stepIndex,
    state:action.state,
    ...(action.note ? { note:action.note } : {})
  };
  return validateMissionProgress(progress, stepCount);
}

export async function hashMissionActionPayload(
  payload: MissionActionPayload,
  baseProgress: MissionStepProgress[],
  missionScope?: { ownerId: string; missionId: string; steps: string[] }
): Promise<string> {
  const canonical = JSON.stringify({
    action:{ stepIndex:payload.stepIndex, state:payload.state, ...(payload.note ? { note:payload.note } : {}) },
    baseProgress,
    ...(missionScope ? { missionScope } : {})
  });
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical)));
  return [...digest].map(byte => byte.toString(16).padStart(2,"0")).join("");
}
