/**
 * Deterministic, opt-in task-aware model routing.
 * The existing Llama model remains the sole automatic default.
 * Alternative IDs are drawn from the repository's evaluation catalog, but
 * availability/free allocation must be independently confirmed by the operator.
 * No automatic inference retry is performed to avoid unexpected quota use.
 */
import type { Env } from "./types";
export const DEFAULT_MODEL_ID: keyof AiModels = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
export type ModelTask = "general" | "reasoning" | "coding" | "research" | "planning";
export type ModelRouteStrategy = "default" | "configured";
type ModelId = keyof AiModels;
const APPROVED_MODEL_IDS = new Set<ModelId>([
  DEFAULT_MODEL_ID,
  "@cf/google/gemma-4-26b-a4b-it",
  "@cf/zai-org/glm-4.7-flash"
]);
const MODEL_ENV_BY_TASK: Record<ModelTask, "AI_MODEL_GENERAL" | "AI_MODEL_REASONING" | "AI_MODEL_CODING" | "AI_MODEL_RESEARCH" | "AI_MODEL_PLANNING"> = {
  general: "AI_MODEL_GENERAL",
  reasoning: "AI_MODEL_REASONING",
  coding: "AI_MODEL_CODING",
  research: "AI_MODEL_RESEARCH",
  planning: "AI_MODEL_PLANNING"
};
export interface ModelRoute {
  task: ModelTask;
  model: ModelId;
  strategy: ModelRouteStrategy;
  routingEnabled: boolean;
}
export function classifyModelTask(text: string): ModelTask {
  const value = text.toLowerCase();
  if (/\b(code|coding|typescript|javascript|python|sql|debug|bug|compile|program|api|function|script|repository|github)\b/.test(value)) return "coding";
  if (/\b(research|sources|citations?|latest|news|current|market data|look up|investigate)\b/.test(value)) return "research";
  if (/\b(plan|planning|roadmap|mission|schedule|steps|strategy)\b/.test(value)) return "planning";
  if (/\b(analy[sz]e|reason|logic|evaluate|decision|trade[- ]?off|calculate|complex|architecture|design|compare)\b/.test(value)) return "reasoning";
  return "general";
}
export function resolveModelRoute(task: ModelTask, env: Pick<Env,
  "AI_MODEL_ROUTING_ENABLED" | "AI_MODEL_FREE_TIER_REVIEWED" |
  "AI_MODEL_GENERAL" | "AI_MODEL_REASONING" | "AI_MODEL_CODING" |
  "AI_MODEL_RESEARCH" | "AI_MODEL_PLANNING"
>): ModelRoute {
  const routingEnabled = env.AI_MODEL_ROUTING_ENABLED === "true" && env.AI_MODEL_FREE_TIER_REVIEWED === "true";
  if (!routingEnabled) return { task, model: DEFAULT_MODEL_ID, strategy: "default", routingEnabled: false };
  const configured = env[MODEL_ENV_BY_TASK[task]];
  if (typeof configured !== "string" || !APPROVED_MODEL_IDS.has(configured as ModelId)) {
    return { task, model: DEFAULT_MODEL_ID, strategy: "default", routingEnabled: true };
  }
  return { task, model: configured as ModelId, strategy: configured === DEFAULT_MODEL_ID ? "default" : "configured", routingEnabled: true };
}
