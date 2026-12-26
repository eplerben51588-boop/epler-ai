export type MissionStepState = "pending" | "in_progress" | "completed" | "skipped";
export interface MissionStepProgress { index: number; state: MissionStepState; note?: string; }
const STATES = new Set<MissionStepState>(["pending", "in_progress", "completed", "skipped"]);

/** Validate owner-submitted progress without executing any mission action. */
export function validateMissionProgress(value: unknown, stepCount: number): MissionStepProgress[] | null {
  if (!Array.isArray(value) || value.length !== stepCount || stepCount < 1 || stepCount > 20) return null;
  const result: MissionStepProgress[] = [];
  for (let i = 0; i < value.length; i++) {
    const item = value[i];
    if (!item || typeof item !== "object" || Array.isArray(item)) return null;
    const row = item as Record<string, unknown>;
    if (row.index !== i || typeof row.state !== "string" || !STATES.has(row.state as MissionStepState)) return null;
    if (row.note !== undefined && (typeof row.note !== "string" || row.note.length > 500)) return null;
    result.push({ index: i, state: row.state as MissionStepState, ...(typeof row.note === "string" && row.note.trim() ? { note: row.note.trim() } : {}) });
  }
  const active = result.filter(x => x.state === "in_progress");
  if (active.length > 1) return null;
  if (result.some((x, i) => (x.state === "in_progress" || x.state === "completed") && result.slice(0, i).some(prev => prev.state !== "completed" && prev.state !== "skipped"))) return null;
  return result;
}

export function deriveMissionStatus(progress: MissionStepProgress[]): "queued" | "running" | "completed" {
  if (progress.length && progress.every(x => x.state === "completed" || x.state === "skipped")) return "completed";
  if (progress.some(x => x.state === "in_progress" || x.state === "completed" || x.state === "skipped")) return "running";
  return "queued";
}
