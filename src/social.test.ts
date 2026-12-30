import { describe, expect, it } from "vitest";
import { selectAffiliateLinkPlacement, transitionSocialPost, type SocialPostRecord } from "./social";

const planned: SocialPostRecord = { status: "planned", mediaCleanupStatus: "retained" };

function publishingRecord(): SocialPostRecord {
  const ready = transitionSocialPost(planned, { type: "mark-ready" });
  if (!ready.ok) throw new Error(ready.error);
  const publishing = transitionSocialPost(ready.record, { type: "begin-publish" });
  if (!publishing.ok) throw new Error(publishing.error);
  return publishing.record;
}

describe("social publishing safety state machine", () => {
  it("only makes temporary media eligible after a verified successful publish", () => {
    const published = transitionSocialPost(publishingRecord(), {
      type: "confirm-published", platformPostId: "post-123", permalink: "https://www.instagram.com/p/example/"
    });
    expect(published.ok).toBe(true);
    if (!published.ok) return;
    expect(published.record.mediaCleanupStatus).toBe("eligible");
    const cleaned = transitionSocialPost(published.record, { type: "mark-cleanup-deleted" });
    expect(cleaned.ok).toBe(true);
    if (cleaned.ok) expect(cleaned.record.mediaCleanupStatus).toBe("deleted");
  });

  it("retains temporary media after failed or ambiguous publish outcomes", () => {
    for (const event of [{ type: "mark-failed" }, { type: "mark-unknown" }] as const) {
      const result = transitionSocialPost(publishingRecord(), event);
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.record.mediaCleanupStatus).toBe("retained");
        expect(transitionSocialPost(result.record, { type: "mark-cleanup-deleted" }).ok).toBe(false);
      }
    }
  });

  it("rejects missing IDs, insecure links, and cleanup before publication", () => {
    const current = publishingRecord();
    expect(transitionSocialPost(current, {
      type: "confirm-published", platformPostId: "", permalink: "https://instagram.com/p/ok"
    }).ok).toBe(false);
    expect(transitionSocialPost(current, {
      type: "confirm-published", platformPostId: "post-1", permalink: "http://instagram.com/p/ok"
    }).ok).toBe(false);
    expect(transitionSocialPost(planned, { type: "mark-cleanup-deleted" }).ok).toBe(false);
  });

  it("rejects malformed or internally inconsistent current records", () => {
    const malformed: unknown[] = [
      null,
      {},
      { status: "published", mediaCleanupStatus: "retained" },
      { status: "failed", mediaCleanupStatus: "eligible", platformPostId: "old", permalink: "https://instagram.com/p/old" },
      { status: "planned", mediaCleanupStatus: "retained", unexpected: true },
      { status: "planned", mediaCleanupStatus: "retained", platformPostId: "only-id" }
    ];
    for (const record of malformed) {
      expect(transitionSocialPost(record as unknown as SocialPostRecord, { type: "mark-ready" }).ok).toBe(false);
    }
  });

  it("rejects malformed event payloads and does not truncate platform IDs", () => {
    const current = publishingRecord();
    const invalidEvents: unknown[] = [
      { type: "confirm-published", platformPostId: "x".repeat(257), permalink: "https://instagram.com/p/ok" },
      { type: "confirm-published", platformPostId: "post\n123", permalink: "https://instagram.com/p/ok" },
      { type: "confirm-published", platformPostId: "post-1", permalink: "https://user:pass@instagram.com/p/ok" },
      { type: "confirm-published", platformPostId: "post-1", permalink: "https://instagram.com/" + "x".repeat(2050) },
      { type: "mark-failed", extra: true },
      null
    ];
    for (const event of invalidEvents) {
      expect(transitionSocialPost(current, event as never).ok).toBe(false);
    }
  });

  it("rejects symbol, hidden, accessor-backed, and hostile proxy records without invoking getters", () => {
    let getterCalls = 0;
    const accessorRecord = { status: "planned", mediaCleanupStatus: "retained" } as Record<string, unknown>;
    Object.defineProperty(accessorRecord, "status", { enumerable: true, get() { getterCalls++; return "planned"; } });
    const hiddenRecord = { status: "planned", mediaCleanupStatus: "retained" };
    Object.defineProperty(hiddenRecord, "hidden", { enumerable: false, value: true });
    const symbolRecord = { status: "planned", mediaCleanupStatus: "retained", [Symbol("extra")]: true };
    const hostileProxy = new Proxy({}, { ownKeys() { throw new Error("blocked"); } });
    for (const record of [accessorRecord, hiddenRecord, symbolRecord, hostileProxy]) {
      expect(transitionSocialPost(record as never, { type: "mark-ready" }).ok).toBe(false);
    }
    expect(getterCalls).toBe(0);
  });

  it("rejects accessor-backed and symbol-bearing events without invoking getters", () => {
    let getterCalls = 0;
    const event = { type: "mark-failed" } as Record<string, unknown>;
    Object.defineProperty(event, "type", { enumerable: true, get() { getterCalls++; return "mark-failed"; } });
    const symbolEvent = { type: "mark-failed", [Symbol("extra")]: true };
    expect(transitionSocialPost(publishingRecord(), event as never).ok).toBe(false);
    expect(transitionSocialPost(publishingRecord(), symbolEvent as never).ok).toBe(false);
    expect(getterCalls).toBe(0);
  });

  it("clears stale publication metadata when a failed post is retried", () => {
    const failed: SocialPostRecord = { status: "failed", mediaCleanupStatus: "retained" };
    const ready = transitionSocialPost(failed, { type: "mark-ready" });
    expect(ready.ok).toBe(true);
    if (ready.ok) {
      expect(ready.record.platformPostId).toBeUndefined();
      expect(ready.record.permalink).toBeUndefined();
      expect(ready.record.mediaCleanupStatus).toBe("retained");
    }
  });
});

describe("affiliate product-link placement", () => {
  it("uses the dedicated platform field when it accepts affiliate URLs", () => {
    expect(selectAffiliateLinkPlacement(true)).toBe("native_product_link_field");
  });

  it("falls back to the caption when no dedicated affiliate URL field exists", () => {
    expect(selectAffiliateLinkPlacement(false)).toBe("caption");
  });

  it("includes both placements only when the user explicitly asks", () => {
    expect(selectAffiliateLinkPlacement(true, true)).toBe("native_product_link_field_and_caption");
    expect(selectAffiliateLinkPlacement(false, true)).toBe("caption");
  });
});
