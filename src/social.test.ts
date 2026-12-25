import { describe, expect, it } from "vitest";
import { selectAffiliateLinkPlacement, transitionSocialPost, type SocialPostRecord } from "./social";

const planned: SocialPostRecord = { status: "planned", mediaCleanupStatus: "retained" };

describe("social publishing safety state machine", () => {
  it("only makes temporary media eligible after a verified successful publish", () => {
    const ready = transitionSocialPost(planned, { type: "mark-ready" });
    expect(ready.ok).toBe(true);
    if (!ready.ok) return;
    const publishing = transitionSocialPost(ready.record, { type: "begin-publish" });
    expect(publishing.ok).toBe(true);
    if (!publishing.ok) return;
    const published = transitionSocialPost(publishing.record, {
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
    const ready = transitionSocialPost(planned, { type: "mark-ready" });
    if (!ready.ok) throw new Error(ready.error);
    const publishing = transitionSocialPost(ready.record, { type: "begin-publish" });
    if (!publishing.ok) throw new Error(publishing.error);
    for (const event of [{ type: "mark-failed" }, { type: "mark-unknown" }] as const) {
      const result = transitionSocialPost(publishing.record, event);
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.record.mediaCleanupStatus).toBe("retained");
        expect(transitionSocialPost(result.record, { type: "mark-cleanup-deleted" }).ok).toBe(false);
      }
    }
  });

  it("rejects missing IDs, insecure links, and cleanup before publication", () => {
    const ready = transitionSocialPost(planned, { type: "mark-ready" });
    if (!ready.ok) throw new Error(ready.error);
    const publishing = transitionSocialPost(ready.record, { type: "begin-publish" });
    if (!publishing.ok) throw new Error(publishing.error);
    expect(transitionSocialPost(publishing.record, {
      type: "confirm-published", platformPostId: "", permalink: "https://instagram.com/p/ok"
    }).ok).toBe(false);
    expect(transitionSocialPost(publishing.record, {
      type: "confirm-published", platformPostId: "post-1", permalink: "http://instagram.com/p/ok"
    }).ok).toBe(false);
    expect(transitionSocialPost(planned, { type: "mark-cleanup-deleted" }).ok).toBe(false);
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
