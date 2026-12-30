import { describe, expect, it } from "vitest";
import { campaignJobIdempotencyKey, transitionCampaignJob, type CampaignJobRecord } from "./campaign-jobs";

const queued: CampaignJobRecord = {
  status: "queued", attemptCount: 0, maxAttempts: 3, availableAt: 1000
};

describe("durable campaign job lifecycle", () => {
  it("claims due work once and completes only under an active lease", () => {
    const claimed = transitionCampaignJob(queued, { type: "claim", now: 1000, leaseMs: 30_000 });
    expect(claimed.ok).toBe(true);
    if (!claimed.ok) return;
    expect(claimed.record.attemptCount).toBe(1);
    expect(transitionCampaignJob(claimed.record, { type: "claim", now: 2000, leaseMs: 30_000 }).ok).toBe(false);
    const completed = transitionCampaignJob(claimed.record, { type: "succeed", now: 2000 });
    expect(completed.ok).toBe(true);
    if (completed.ok) expect(completed.record.status).toBe("succeeded");
  });

  it("reclaims an expired lease and rejects a stale worker completion", () => {
    const first = transitionCampaignJob(queued, { type: "claim", now: 1000, leaseMs: 1000 });
    if (!first.ok) throw new Error(first.error);
    const second = transitionCampaignJob(first.record, { type: "claim", now: 2000, leaseMs: 1000 });
    expect(second.ok).toBe(true);
    expect(transitionCampaignJob(first.record, { type: "succeed", now: 2001 }).ok).toBe(false);
  });

  it("retries transient errors with a delay and stops at the attempt limit", () => {
    const first = transitionCampaignJob(queued, { type: "claim", now: 1000, leaseMs: 5000 });
    if (!first.ok) throw new Error(first.error);
    const retry = transitionCampaignJob(first.record, {
      type: "retryable-failure", now: 1100, retryDelayMs: 500, errorCode: "provider_timeout"
    });
    expect(retry.ok).toBe(true);
    if (!retry.ok) return;
    expect(retry.record.status).toBe("retry_wait");
    expect(transitionCampaignJob(retry.record, { type: "claim", now: 1599, leaseMs: 5000 }).ok).toBe(false);
    const second = transitionCampaignJob(retry.record, { type: "claim", now: 1600, leaseMs: 5000 });
    if (!second.ok) throw new Error(second.error);
    const third = transitionCampaignJob(second.record, {
      type: "retryable-failure", now: 1700, retryDelayMs: 0, errorCode: "provider_timeout"
    });
    if (!third.ok) throw new Error(third.error);
    const last = transitionCampaignJob(third.record, { type: "claim", now: 1700, leaseMs: 5000 });
    if (!last.ok) throw new Error(last.error);
    const exhausted = transitionCampaignJob(last.record, {
      type: "retryable-failure", now: 1800, retryDelayMs: 0, errorCode: "provider_timeout"
    });
    expect(exhausted.ok).toBe(true);
    if (exhausted.ok) expect(exhausted.record.status).toBe("failed");
  });

  it("cancels queued jobs and flags leased work without allowing new retries", () => {
    const cancelled = transitionCampaignJob(queued, { type: "cancel" });
    expect(cancelled.ok && cancelled.record.status).toBe("cancelled");
    const claimed = transitionCampaignJob(queued, { type: "claim", now: 1000, leaseMs: 5000 });
    if (!claimed.ok) throw new Error(claimed.error);
    const requested = transitionCampaignJob(claimed.record, { type: "cancel" });
    if (!requested.ok) throw new Error(requested.error);
    expect(requested.record.cancellationRequested).toBe(true);
    expect(transitionCampaignJob(requested.record, { type: "succeed", now: 1100 }).ok).toBe(false);
    const stopped = transitionCampaignJob(requested.record, {
      type: "retryable-failure", now: 1100, retryDelayMs: 0, errorCode: "cancelled_by_owner"
    });
    expect(stopped.ok && stopped.record.status).toBe("cancelled");
  });

  it("rejects malformed runtime records, extra fields, and impossible state combinations", () => {
    expect(transitionCampaignJob(null as never, {type:"cancel"})).toMatchObject({ok:false});
    expect(transitionCampaignJob({...queued,status:"mystery"} as never, {type:"cancel"})).toMatchObject({ok:false});
    expect(transitionCampaignJob({...queued,attemptCount:Number.NaN}, {type:"cancel"})).toMatchObject({ok:false});
    expect(transitionCampaignJob({...queued,unexpected:"value"} as never, {type:"cancel"})).toMatchObject({ok:false});
    expect(transitionCampaignJob({...queued,status:"retry_wait",attemptCount:0,lastErrorCode:"timeout"}, {type:"cancel"})).toMatchObject({ok:false});
    expect(transitionCampaignJob({...queued,status:"retry_wait",attemptCount:1}, {type:"cancel"})).toMatchObject({ok:false});
    expect(transitionCampaignJob({...queued,cancellationRequested:true}, {type:"cancel"})).toMatchObject({ok:false});
    expect(transitionCampaignJob(queued, null as never)).toMatchObject({ok:false});
    expect(transitionCampaignJob(queued, {type:"unknown"} as never)).toMatchObject({ok:false});
    expect(transitionCampaignJob(queued, {type:"cancel",unexpected:true} as never)).toMatchObject({ok:false});
    expect(transitionCampaignJob(queued, {type:"claim",now:1000,leaseMs:1000,unexpected:true} as never)).toMatchObject({ok:false});
  });

  it("rejects stale lease completions and failures at the exact expiry boundary", () => {
    const claimed = transitionCampaignJob(queued, {type:"claim",now:1000,leaseMs:1000});
    if (!claimed.ok) throw new Error(claimed.error);
    expect(transitionCampaignJob(claimed.record,{type:"succeed",now:2000}).ok).toBe(false);
    expect(transitionCampaignJob(claimed.record,{type:"retryable-failure",now:2000,retryDelayMs:0,errorCode:"timeout"}).ok).toBe(false);
    expect(transitionCampaignJob(claimed.record,{type:"permanent-failure",now:2000,errorCode:"invalid"}).ok).toBe(false);
    expect(transitionCampaignJob(claimed.record,{type:"permanent-failure",now:1999,errorCode:"invalid"}).ok).toBe(true);
  });

  it("rejects malformed error codes and timestamp overflow", () => {
    const claimed = transitionCampaignJob(queued, {type:"claim",now:1000,leaseMs:1000});
    if (!claimed.ok) throw new Error(claimed.error);
    expect(transitionCampaignJob(claimed.record,{type:"retryable-failure",now:1100,retryDelayMs:0,errorCode:null} as never)).toMatchObject({ok:false});
    expect(transitionCampaignJob(queued,{type:"claim",now:Number.MAX_VALUE,leaseMs:1000})).toMatchObject({ok:false});
    expect(transitionCampaignJob(claimed.record,{type:"renew",now:1100,leaseMs:Number.MAX_SAFE_INTEGER})).toMatchObject({ok:false});
  });

  it("enforces safe counters and lease fields that match the job status", () => {
    expect(transitionCampaignJob({...queued, attemptCount: Number.MAX_SAFE_INTEGER + 1}, {type:"cancel"})).toMatchObject({ok:false});
    expect(transitionCampaignJob({...queued, maxAttempts: Number.MAX_SAFE_INTEGER + 1}, {type:"cancel"})).toMatchObject({ok:false});
    expect(transitionCampaignJob({...queued, status:"leased"}, {type:"cancel"})).toMatchObject({ok:false});
    expect(transitionCampaignJob({...queued, leaseUntil: 2000}, {type:"cancel"})).toMatchObject({ok:false});
    expect(transitionCampaignJob({...queued, lastErrorCode: ""}, {type:"cancel"})).toMatchObject({ok:false});
    expect(transitionCampaignJob({...queued, lastErrorCode: "x".repeat(101)}, {type:"cancel"})).toMatchObject({ok:false});
  });

  it("keeps a cancellation request final when the leased worker reports permanent failure", () => {
    const claimed = transitionCampaignJob(queued, {type:"claim",now:1000,leaseMs:1000});
    if (!claimed.ok) throw new Error(claimed.error);
    const requested = transitionCampaignJob(claimed.record, {type:"cancel"});
    if (!requested.ok) throw new Error(requested.error);
    const finalized = transitionCampaignJob(requested.record, {
      type:"permanent-failure", now:1100, errorCode:"provider_rejected"
    });
    expect(finalized.ok).toBe(true);
    if (finalized.ok) {
      expect(finalized.record.status).toBe("cancelled");
      expect(finalized.record.leaseUntil).toBeUndefined();
      expect(finalized.record.lastErrorCode).toBe("provider_rejected");
    }
  });

  it("finalizes cancellation after a cancelled worker lease expires", () => {
    const claimed = transitionCampaignJob(queued, {type:"claim",now:1000,leaseMs:1000});
    if (!claimed.ok) throw new Error(claimed.error);
    const requested = transitionCampaignJob(claimed.record, {type:"cancel"});
    if (!requested.ok) throw new Error(requested.error);
    const finalized = transitionCampaignJob(requested.record, {type:"claim",now:2000,leaseMs:1000});
    expect(finalized.ok).toBe(true);
    if (finalized.ok) {
      expect(finalized.record.status).toBe("cancelled");
      expect(finalized.record.leaseUntil).toBeUndefined();
    }
  });

  it("rejects malformed idempotency-key arguments without throwing", () => {
    expect(() => campaignJobIdempotencyKey(null as never, 1, 1, "facebook", "publish")).toThrow();
    expect(() => campaignJobIdempotencyKey("abc", Number.MAX_SAFE_INTEGER + 1, 1, "facebook", "publish")).toThrow();
    expect(() => campaignJobIdempotencyKey("abc", 1, 1, null as never, "publish")).toThrow();
    expect(() => campaignJobIdempotencyKey("abc", 1, 1, "facebook", "delete" as never)).toThrow();
    expect(() => campaignJobIdempotencyKey("x".repeat(129), 1, 1, "facebook", "publish")).toThrow();
    expect(() => campaignJobIdempotencyKey("bad:identity", 1, 1, "facebook", "publish")).toThrow();
  });

  it("builds stable distinct idempotency keys for generation and platform publishing", () => {
    expect(campaignJobIdempotencyKey("abc", 2, 1, "facebook", "generate"))
      .not.toBe(campaignJobIdempotencyKey("abc", 2, 1, "facebook", "publish"));
    expect(campaignJobIdempotencyKey("abc", 2, 1, "facebook", "publish"))
      .not.toBe(campaignJobIdempotencyKey("abc", 2, 1, "tiktok", "publish"));
    expect(() => campaignJobIdempotencyKey("abc", 0, 1, "facebook", "publish")).toThrow();
  });

  it("rejects symbol keys and accessor properties without invoking getters", () => {
    const accessorRecord = Object.defineProperty({...queued}, "status", {
      enumerable: true,
      get() { throw new Error("getter must not run"); }
    });
    expect(transitionCampaignJob(accessorRecord as never, {type:"cancel"})).toMatchObject({ok:false});
    const symbolRecord = {...queued, [Symbol("hidden")]: "value"} as never;
    expect(transitionCampaignJob(symbolRecord, {type:"cancel"})).toMatchObject({ok:false});
    const accessorEvent = Object.defineProperty({type:"cancel"}, "type", {
      enumerable: true,
      get() { throw new Error("getter must not run"); }
    });
    expect(transitionCampaignJob(queued, accessorEvent as never)).toMatchObject({ok:false});
  });

  it("does not invoke event accessors while validating the event type", () => {
    let getterCalls = 0;
    const event = Object.defineProperty({}, "type", {
      enumerable: true,
      get() { getterCalls++; return "cancel"; }
    });
    expect(transitionCampaignJob(queued, event as never)).toMatchObject({ok:false});
    expect(getterCalls).toBe(0);
  });

  it("rejects non-enumerable record and event fields", () => {
    const hiddenStatus = Object.defineProperty({...queued}, "status", {
      value: "queued", enumerable: false, configurable: true
    });
    expect(transitionCampaignJob(hiddenStatus as never, {type:"cancel"})).toMatchObject({ok:false});

    const hiddenType = Object.defineProperty({type:"cancel"}, "type", {
      value: "cancel", enumerable: false, configurable: true
    });
    expect(transitionCampaignJob(queued, hiddenType as never)).toMatchObject({ok:false});
  });

  it("fails closed when hostile proxies throw during reflection or property access", () => {
    const reflectionProxy = new Proxy(queued, {
      getPrototypeOf() { throw new Error("blocked reflection"); }
    });
    expect(transitionCampaignJob(reflectionProxy, {type:"cancel"})).toMatchObject({ok:false});
    const readProxy = new Proxy(queued, {
      get(target, property, receiver) {
        if (property === "status") throw new Error("blocked property read");
        return Reflect.get(target, property, receiver);
      }
    });
    expect(transitionCampaignJob(readProxy, {type:"cancel"})).toMatchObject({ok:false});
  });

});
