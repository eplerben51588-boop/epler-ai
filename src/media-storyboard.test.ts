import { describe, expect, it } from "vitest";
import { createStoryboard, storyboardCsv } from "../public/media-storyboard-core.js";

describe("local script-to-storyboard planner", () => {
  it("creates bounded scenes with shot and transition suggestions", () => {
    const scenes = createStoryboard("A bold opening hook! Show the product design. Then explain how to use it.");
    expect(scenes).toHaveLength(3);
    expect(scenes[0].shot).toContain("Opening hook");
    expect(scenes[1].shot).toContain("Product macro");
    expect(scenes[2].shot).toContain("demonstration");
    expect(scenes.every(scene => scene.duration >= 3 && scene.duration <= 8)).toBe(true);
  });

  it("limits scene count and exports escaped CSV fields", () => {
    const scenes = createStoryboard(Array.from({length:35},(_,i)=>"Scene "+i+".").join(" "));
    expect(scenes).toHaveLength(30);
    const csv = storyboardCsv([{id:1,duration:4,narration:'Say "hello"',shot:"Close-up",visual:"A, B",transition:"Cut"}]);
    expect(csv).toContain('"Say ""hello"""');
    expect(csv).toContain('"A, B"');
  });

  it("handles blank scripts", () => {
    expect(createStoryboard("   ")).toEqual([]);
    expect(storyboardCsv([])).toContain("Scene,Duration seconds");
  });
});
