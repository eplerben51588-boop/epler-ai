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

const POST_STATUSES = new Set<SocialPostStatus>(["planned", "ready", "publishing", "published", "failed", "unknown"]);
const CLEANUP_STATUSES = new Set<MediaCleanupStatus>(["retained", "eligible", "deleted"]);
const MAX_PLATFORM_POST_ID_LENGTH = 256;
const MAX_PERMALINK_LENGTH = 2048;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  try {
    const prototype = Object.getPrototypeOf(value);
    return prototype === Object.prototype || prototype === null;
  } catch {
    return false;
  }
}

function hasOnlyKeys(value: Record<string, unknown>, allowed: readonly string[]): boolean {
  try {
    return Reflect.ownKeys(value).every((key) => {
      if (typeof key !== "string" || !allowed.includes(key)) return false;
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      return !!descriptor && descriptor.enumerable === true &&
        Object.prototype.hasOwnProperty.call(descriptor, "value");
    });
  } catch {
    return false;
  }
}

function isSafePlatformPostId(value: unknown): value is string {
  return typeof value === "string"
    && value.length > 0
    && value.length <= MAX_PLATFORM_POST_ID_LENGTH
    && value.trim() === value
    && !/[\u0000-\u001f\u007f]/.test(value);
}

function canonicalSafePermalink(value: unknown): string | null {
  if (typeof value !== "string" || value.length === 0 || value.length > MAX_PERMALINK_LENGTH
    || value.trim() !== value || /[\u0000-\u001f\u007f]/.test(value)) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || !url.hostname || url.username || url.password) return null;
    return url.href;
  } catch {
    return null;
  }
}

function isValidSocialPostRecord(value: unknown): value is SocialPostRecord {
  if (!isPlainRecord(value) || !hasOnlyKeys(value, ["status", "platformPostId", "permalink", "mediaCleanupStatus"])) return false;
  if (typeof value.status !== "string" || !POST_STATUSES.has(value.status as SocialPostStatus)) return false;
  if (typeof value.mediaCleanupStatus !== "string" || !CLEANUP_STATUSES.has(value.mediaCleanupStatus as MediaCleanupStatus)) return false;

  const hasId = Object.prototype.hasOwnProperty.call(value, "platformPostId");
  const hasPermalink = Object.prototype.hasOwnProperty.call(value, "permalink");
  if (hasId !== hasPermalink) return false;
  if (hasId && (!isSafePlatformPostId(value.platformPostId) || canonicalSafePermalink(value.permalink) === null)) return false;

  if (value.status === "published") {
    return hasId && (value.mediaCleanupStatus === "eligible" || value.mediaCleanupStatus === "deleted");
  }
  return !hasId && value.mediaCleanupStatus === "retained";
}

function isValidSocialPostEvent(value: unknown): value is SocialPostEvent {
  if (!isPlainRecord(value) || !hasOnlyKeys(value, ["type", "platformPostId", "permalink"]) ||
      typeof value.type !== "string") return false;
  switch (value.type) {
    case "mark-ready":
    case "begin-publish":
    case "mark-failed":
    case "mark-unknown":
    case "mark-cleanup-deleted":
      return hasOnlyKeys(value, ["type"]);
    case "confirm-published":
      return hasOnlyKeys(value, ["type", "platformPostId", "permalink"])
        && isSafePlatformPostId(value.platformPostId)
        && canonicalSafePermalink(value.permalink) !== null;
    default:
      return false;
  }
}

export function transitionSocialPost(
  current: SocialPostRecord,
  event: SocialPostEvent
): { ok: true; record: SocialPostRecord } | { ok: false; error: string } {
  if (!isValidSocialPostRecord(current)) {
    return { ok: false, error: "The current social post record is malformed or internally inconsistent." };
  }
  if (!isValidSocialPostEvent(event)) {
    return { ok: false, error: "The social post event is malformed or contains unsafe publication data." };
  }

  const next: SocialPostRecord = { ...current };
  switch (event.type) {
    case "mark-ready":
      if (current.status !== "planned" && current.status !== "failed") {
        return { ok: false, error: "Only planned or failed posts can be marked ready." };
      }
      next.status = "ready";
      next.mediaCleanupStatus = "retained";
      delete next.platformPostId;
      delete next.permalink;
      break;
    case "begin-publish":
      if (current.status !== "ready") return { ok: false, error: "Only ready posts can enter publishing." };
      next.status = "publishing";
      break;
    case "confirm-published": {
      if (current.status !== "publishing") {
        return { ok: false, error: "Only an in-flight post can be confirmed as published." };
      }
      const permalink = canonicalSafePermalink(event.permalink);
      if (!permalink) return { ok: false, error: "A publishing post needs a verified platform ID and HTTPS permalink before it can be marked published." };
      next.status = "published";
      next.platformPostId = event.platformPostId;
      next.permalink = permalink;
      next.mediaCleanupStatus = "eligible";
      break;
    }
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
