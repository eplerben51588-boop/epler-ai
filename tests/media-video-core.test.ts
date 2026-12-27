import { describe, expect, it } from "vitest";
import { getVideoCropRect, getVideoExportProfile } from "../public/media-video-core.js";

describe("local video crop and export profiles",()=>{
  it("preserves original framing",()=>expect(getVideoCropRect(1920,1080)).toEqual({x:0,y:0,width:1920,height:1080}));
  it("center-crops to vertical, square, and landscape ratios",()=>{
    expect(getVideoCropRect(1920,1080,"vertical").width).toBeCloseTo(607.5);
    expect(getVideoCropRect(1920,1080,"square")).toEqual({x:420,y:0,width:1080,height:1080});
    expect(getVideoCropRect(1080,1920,"landscape").height).toBeCloseTo(607.5);
  });
  it("creates bounded even-dimension export profiles",()=>{
    const profile=getVideoExportProfile("1080p",24,"high","vertical",1920,1080);
    expect(profile.width%2).toBe(0);expect(profile.height%2).toBe(0);
    expect(profile.frameRate).toBe(24);expect(profile.videoBitsPerSecond).toBe(5000000);
    expect(profile.width).toBeLessThanOrEqual(1920);
    const fullHd=getVideoExportProfile("1080p",30,"standard","original",1920,1080);
    expect(fullHd.width).toBe(1920);
    expect(fullHd.height).toBe(1080);
  });
  it("rejects invalid dimensions and unsupported presets",()=>{
    expect(()=>getVideoCropRect(0,1080)).toThrow(TypeError);
    expect(()=>getVideoCropRect(1920,1080,"panorama")).toThrow(TypeError);
    expect(()=>getVideoExportProfile("4k",60,"ultra")).toThrow(TypeError);
  });
});
