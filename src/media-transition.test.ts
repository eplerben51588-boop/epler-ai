import { describe, expect, it } from "vitest";
import { getTransitionState } from "../public/media-transition-core.js";

describe("slideshow transitions", () => {
  it("starts transitions only in the final configured interval", () => {
    expect(getTransitionState(1.9, 3, .7, "crossfade").active).toBe(false);
    expect(getTransitionState(2.65, 3, .7, "crossfade").active).toBe(true);
    expect(getTransitionState(2.65, 3, .7, "crossfade").progress).toBeCloseTo(.5,1);
    expect(getTransitionState(2.65, 3, .7, "crossfade").mode).toBe("crossfade");
    expect(getTransitionState(3, 3, .7, "crossfade").progress).toBe(1);
  });
  it("supports fade and wipe, while cut and the final scene stay inactive", () => {
    expect(getTransitionState(2.5,3,.6,"fade").mode).toBe("fade");
    expect(getTransitionState(2.5,3,.6,"wipe").mode).toBe("wipe");
    expect(getTransitionState(2.5,3,.6,"cut").active).toBe(false);
    expect(getTransitionState(2.5,3,.6,"wipe",true).active).toBe(false);
  });
  it("bounds transition duration to half the scene and clamps progress", () => {
    expect(getTransitionState(0,1,4,"wipe")).toEqual({active:false,progress:0,mode:"wipe"});
    expect(getTransitionState(2,1,4,"wipe").progress).toBe(1);
  });
});
