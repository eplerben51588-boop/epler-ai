import { describe, expect, it } from "vitest";
import { attachProviderHealth, parseReviewedModelCatalog } from "./media-catalog";
describe("reviewed media model catalog", () => {
 const valid = JSON.stringify({ revision:"catalog-1", models:[{ provider:"fal.ai", modelId:"fal-ai/video", enabled:true, operations:["text-to-video"], aspectRatios:["9:16"], resolutions:["720p"], maxDurationSeconds:10, estimateCostUsd:.5 }] });
 it("parses reviewed model profiles", () => { const r=parseReviewedModelCatalog(valid); expect(r.ok).toBe(true); if(r.ok) expect(r.catalog.models).toHaveLength(1); });
 it("rejects invalid and duplicate profiles", () => { expect(parseReviewedModelCatalog("bad").ok).toBe(false); expect(parseReviewedModelCatalog(JSON.stringify({revision:"x",models:[{provider:"unknown"}]})).ok).toBe(false); const v=JSON.parse(valid); v.models.push(v.models[0]); expect(parseReviewedModelCatalog(JSON.stringify(v)).ok).toBe(false); });
 it("attaches live health and credential state without changing catalog facts", () => { const r=parseReviewedModelCatalog(valid); if(!r.ok) throw new Error("fixture invalid"); const models=attachProviderHealth(r.catalog.models,[{provider:"fal.ai",configured:true,reachable:true,apiAuthenticated:true,available:true,checkedAt:"now",reason:"ok"}]); expect(models[0].available).toBe(true); expect(models[0].configured).toBe(true); });
});
