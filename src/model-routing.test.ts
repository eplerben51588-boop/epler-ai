import { describe, expect, it } from "vitest";
import { classifyModelTask, DEFAULT_MODEL_ID, resolveModelRoute } from "./model-routing";
describe("task-aware model routing", () => {
  it("classifies common task types deterministically", () => {
    expect(classifyModelTask("Debug this TypeScript API function")).toBe("coding");
    expect(classifyModelTask("Research the latest sources and news")).toBe("research");
    expect(classifyModelTask("Create a project roadmap and plan")).toBe("planning");
    expect(classifyModelTask("Compare architecture and evaluate trade-offs")).toBe("reasoning");
    expect(classifyModelTask("Hello there")).toBe("general");
  });
  it("keeps Llama as the default unless both explicit gates are enabled", () => {
    const route = resolveModelRoute("coding", { AI_MODEL_CODING: "@cf/zai-org/glm-4.7-flash" });
    expect(route.model).toBe(DEFAULT_MODEL_ID);
    expect(route.strategy).toBe("default");
    expect(route.routingEnabled).toBe(false);
  });
  it("uses an allowlisted override only after explicit free-tier review", () => {
    const route = resolveModelRoute("reasoning", {
      AI_MODEL_ROUTING_ENABLED: "true", AI_MODEL_FREE_TIER_REVIEWED: "true",
      AI_MODEL_REASONING: "@cf/google/gemma-4-26b-a4b-it"
    });
    expect(route.model).toBe("@cf/google/gemma-4-26b-a4b-it");
    expect(route.strategy).toBe("configured");
  });
  it("rejects unknown model IDs and safely falls back", () => {
    const route = resolveModelRoute("research", {
      AI_MODEL_ROUTING_ENABLED: "true", AI_MODEL_FREE_TIER_REVIEWED: "true",
      AI_MODEL_RESEARCH: "@cf/provider/unknown-model"
    });
    expect(route.model).toBe(DEFAULT_MODEL_ID);
    expect(route.strategy).toBe("default");
  });
  it("does not enable routing without the free-tier review gate", () => {
    const route = resolveModelRoute("planning", {
      AI_MODEL_ROUTING_ENABLED: "true", AI_MODEL_PLANNING: "@cf/zai-org/glm-4.7-flash"
    });
    expect(route.model).toBe(DEFAULT_MODEL_ID);
    expect(route.routingEnabled).toBe(false);
  });
});
