import { describe, expect, it } from "vitest";
import { validateCampaignTemporaryAssetCleanup } from "./campaign-cleanup";

const valid = {
  ownerId: "owner-1",
  actorId: "owner-1",
  campaignId: "campaign-1",
  asset: {
    ownerId: "owner-1",
    campaignId: "campaign-1",
    assetId: "temporary-1",
    provenance: "epler_campaign_temporary",
    temporary: true
  },
  post: {
    status: "published",
    platformPostId: "post-1",
    permalink: "https://www.instagram.com/p/example/",
    mediaCleanupStatus: "eligible"
  }
};

describe("campaign temporary media cleanup gate", () => {
  it("allows only owner-owned temporary campaign assets after verified publication", () => {
    expect(validateCampaignTemporaryAssetCleanup(valid).ok).toBe(true);
  });

  it("rejects original media, user uploads, and provider outputs", () => {
    for (const provenance of ["user_original", "user_upload", "provider_output"]) {
      expect(validateCampaignTemporaryAssetCleanup({
        ...valid, asset: { ...valid.asset, provenance }
      }).ok).toBe(false);
    }
    expect(validateCampaignTemporaryAssetCleanup({
      ...valid, asset: { ...valid.asset, temporary: false }
    }).ok).toBe(false);
  });

  it("rejects wrong owners, wrong campaigns, and unsafe asset identifiers", () => {
    expect(validateCampaignTemporaryAssetCleanup({ ...valid, actorId: "intruder" }).ok).toBe(false);
    expect(validateCampaignTemporaryAssetCleanup({
      ...valid, asset: { ...valid.asset, ownerId: "other-owner" }
    }).ok).toBe(false);
    expect(validateCampaignTemporaryAssetCleanup({
      ...valid, asset: { ...valid.asset, campaignId: "other-campaign" }
    }).ok).toBe(false);
    expect(validateCampaignTemporaryAssetCleanup({
      ...valid, asset: { ...valid.asset, assetId: "bad\u0000id" }
    }).ok).toBe(false);
  });

  it("retains assets when publishing failed, is ambiguous, or cleanup is already complete", () => {
    for (const status of ["failed", "unknown", "publishing", "ready"]) {
      expect(validateCampaignTemporaryAssetCleanup({
        ...valid, post: { status, mediaCleanupStatus: "retained" }
      }).ok).toBe(false);
    }
    expect(validateCampaignTemporaryAssetCleanup({
      ...valid, post: { ...valid.post, mediaCleanupStatus: "deleted" }
    }).ok).toBe(false);
  });

  it("fails closed on accessor-backed, hidden, symbol, and hostile proxy inputs", () => {
    let getterCalls = 0;
    const asset = { ...valid.asset };
    Object.defineProperty(asset, "assetId", {
      enumerable: true,
      get() { getterCalls++; return "temporary-1"; }
    });
    expect(validateCampaignTemporaryAssetCleanup({ ...valid, asset }).ok).toBe(false);
    expect(getterCalls).toBe(0);
    const hidden = { ...valid };
    Object.defineProperty(hidden, "hidden", { enumerable: false, value: true });
    expect(validateCampaignTemporaryAssetCleanup(hidden).ok).toBe(false);
    expect(validateCampaignTemporaryAssetCleanup({ ...valid, [Symbol("extra")]: true }).ok).toBe(false);
    const hostile = new Proxy({}, { ownKeys() { throw new Error("blocked"); } });
    expect(validateCampaignTemporaryAssetCleanup(hostile).ok).toBe(false);
  });
});
