export type SocialPlatform = "facebook" | "tiktok" | "threads" | "instagram";
export type SocialPostStatus = "planned" | "ready" | "publishing" | "published" | "failed" | "unknown";
export type MediaCleanupStatus = "retained" | "eligible" | "deleted";

export interface SocialPostRecord {
  status: SocialPostStatus;
  platformPostId?: string;
  permalink?: string;
  mediaCleanupStatus: MediaCleanupStatus;
}

export type SocialPostEvent =
  | { type: "mark-ready" }
  | { type: "begin-publish" }
  | { type: "confirm-published"; platformPostId: string; permalink: string }
  | { type: "mark-failed" }
  | { type: "mark-unknown" }
  | { type: "mark-cleanup-deleted" };

export function transitionSocialPost(
  current: SocialPostRecord,
  event: SocialPostEvent
): { ok: true; record: SocialPostRecord } | { ok: false; error: string } {
  const next = { ...current };
  switch (event.type) {
    case "mark-ready":
      if (current.status !== "planned" && current.status !== "failed") {
        return { ok: false, error: "Only planned or failed posts can be marked ready." };
      }
      next.status = "ready";
      next.mediaCleanupStatus = "retained";
      break;
    case "begin-publish":
      if (current.status !== "ready") return { ok: false, error: "Only ready posts can enter publishing." };
      next.status = "publishing";
      break;
    case "confirm-published":
      if (current.status !== "publishing" || !event.platformPostId.trim() || !isSafePermalink(event.permalink)) {
        return { ok: false, error: "A publishing post needs a verified platform ID and HTTPS permalink before it can be marked published." };
      }
      next.status = "published";
      next.platformPostId = event.platformPostId.slice(0, 256);
      next.permalink = event.permalink;
      next.mediaCleanupStatus = "eligible";
      break;
    case "mark-failed":
      if (current.status !== "publishing") return { ok: false, error: "Only an in-flight post can be marked failed." };
      next.status = "failed";
      next.mediaCleanupStatus = "retained";
      break;
    case "mark-unknown":
      if (current.status !== "publishing") return { ok: false, error: "Only an in-flight post can have an unknown result." };
      next.status = "unknown";
      next.mediaCleanupStatus = "retained";
      break;
    case "mark-cleanup-deleted":
      if (current.status !== "published" || current.mediaCleanupStatus !== "eligible" || !current.platformPostId || !current.permalink) {
        return { ok: false, error: "Temporary media cleanup requires a verified successful post. Original user media is never eligible." };
      }
      next.mediaCleanupStatus = "deleted";
      break;
  }
  return { ok: true, record: next };
}

function isSafePermalink(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname.length > 0 && !url.username && !url.password;
  } catch {
    return false;
  }
}


export type AffiliateLinkPlacement =
  | "native_product_link_field"
  | "caption"
  | "native_product_link_field_and_caption";

/**
 * Prefer a platform's dedicated field only when it accepts the affiliate URL.
 * A catalog-only product tag is not an arbitrary URL field; its adapter must
 * resolve and validate the matching catalog item separately.
 */
export function selectAffiliateLinkPlacement(
  nativeAffiliateUrlFieldAvailable: boolean,
  alsoIncludeInCaption = false
): AffiliateLinkPlacement {
  if (nativeAffiliateUrlFieldAvailable) {
    return alsoIncludeInCaption
      ? "native_product_link_field_and_caption"
      : "native_product_link_field";
  }
  return "caption";
}
