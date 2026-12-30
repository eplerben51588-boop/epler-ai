import { transitionSocialPost, type SocialPostRecord } from "./social";

export interface CampaignCleanupAsset {
  ownerId: string;
  campaignId: string;
  assetId: string;
  provenance: "epler_campaign_temporary" | "user_original" | "user_upload" | "provider_output";
  temporary: boolean;
}

export interface CampaignCleanupCheck {
  ok: boolean;
  reason: string;
}

/** Validate the exact asset and publication state immediately before a cleanup worker deletes a file. */
export function validateCampaignTemporaryAssetCleanup(input: unknown): CampaignCleanupCheck {
  const reject = (reason: string): CampaignCleanupCheck => ({ ok: false, reason });
  const hasOnlyDataKeys = (value: unknown, allowed: string[]): value is Record<string, unknown> => {
    try {
      if (!value || typeof value !== "object" || Array.isArray(value)) return false;
      const prototype = Object.getPrototypeOf(value);
      if (prototype !== Object.prototype && prototype !== null) return false;
      return Reflect.ownKeys(value).every(key => {
        if (typeof key !== "string" || !allowed.includes(key)) return false;
        const descriptor = Object.getOwnPropertyDescriptor(value, key);
        return !!descriptor && descriptor.enumerable === true &&
          Object.prototype.hasOwnProperty.call(descriptor, "value");
      });
    } catch {
      return false;
    }
  };

  if (!hasOnlyDataKeys(input, ["ownerId", "actorId", "campaignId", "asset", "post"])) {
    return reject("Cleanup request is malformed or contains unsupported data.");
  }
  const request = input;
  if (typeof request.ownerId !== "string" || !request.ownerId.trim() ||
      typeof request.actorId !== "string" || request.actorId !== request.ownerId ||
      typeof request.campaignId !== "string" || !request.campaignId.trim() || request.campaignId.length > 128) {
    return reject("Cleanup must be authorized by the owning campaign user.");
  }
  if (!hasOnlyDataKeys(request.asset, ["ownerId", "campaignId", "assetId", "provenance", "temporary"])) {
    return reject("Campaign cleanup asset metadata is malformed.");
  }
  const asset = request.asset;
  if (asset.ownerId !== request.ownerId || asset.campaignId !== request.campaignId ||
      typeof asset.assetId !== "string" || !asset.assetId.trim() || asset.assetId.length > 256 ||
      /[\u0000-\u001f\u007f]/.test(asset.assetId)) {
    return reject("Cleanup asset ownership or campaign identity does not match.");
  }
  if (asset.provenance !== "epler_campaign_temporary" || asset.temporary !== true) {
    return reject("Only EPLER-created temporary campaign working files may be cleaned up.");
  }
  if (!hasOnlyDataKeys(request.post, ["status", "platformPostId", "permalink", "mediaCleanupStatus"])) {
    return reject("Verified social publication record is malformed.");
  }
  const post = request.post as unknown as SocialPostRecord;
  const transition = transitionSocialPost(post, { type: "mark-cleanup-deleted" });
  if (!transition.ok) return reject("Cleanup requires a verified successful post and an eligible temporary asset.");
  return { ok: true, reason: "The owner-scoped EPLER temporary campaign asset is eligible for cleanup." };
}
