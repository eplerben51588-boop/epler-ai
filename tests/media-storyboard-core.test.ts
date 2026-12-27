import { describe, expect, it } from "vitest";
import { createStoryboard, storyboardCsv } from "../public/media-storyboard-core.js";

describe("local storyboard planner", () => {
  it("creates editable scene drafts from multilingual sentence boundaries", () => {
    const scenes = createStoryboard("Launch the product. Show the design! 旅を始めよう。");
    expect(scenes).toHaveLength(3);
    expect(scenes.map(scene => scene.id)).toEqual([1, 2, 3]);
    expect(scenes[0].transition).toBe("Fade in");
    expect(scenes[0].narration).toBe("Launch the product.");
    expect(scenes.every(scene => scene.duration >= 3 && scene.duration <= 8)).toBe(true);
  });

  it("returns no scenes for empty input and caps drafts at thirty scenes", () => {
    expect(createStoryboard("   ")).toEqual([]);
    const script = Array.from({ length: 35 }, (_, i) => "Scene " + i + ".").join(" ");
    expect(createStoryboard(script)).toHaveLength(30);
  });

  it("quotes commas and embedded quotes in CSV fields", () => {
    const csv = storyboardCsv([{ id: 1, duration: 4, narration: 'Say "hello", then go', shot: "Close-up", visual: "A, B", transition: "Cut" }]);
    expect(csv.split("\n")).toHaveLength(2);
    expect(csv).toContain('"Say ""hello"", then go"');
    expect(csv).toContain('"A, B"');
  });
});
