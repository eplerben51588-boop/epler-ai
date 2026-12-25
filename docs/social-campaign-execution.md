# Social campaign execution foundation

## Implemented in code

- `src/social.ts` defines a publishing lifecycle state machine.
- A post may move from planned → ready → publishing → published.
- A successful state requires a non-empty platform post ID and a valid HTTPS permalink.
- Failed and ambiguous/unknown results retain the generated asset for retry or review.
- Temporary media cleanup becomes eligible only after a verified publish. Cleanup is a separate state transition; it must never target original user media.
- Unit tests cover successful publication, failed/ambiguous outcomes, unsafe permalinks, and premature cleanup.

## Persistence schema

Apply `migrations/0003_social_campaigns.sql` only after a D1 database is provisioned. It defines:
- Social OAuth connection metadata with a vault reference, not raw tokens.
- Owner-scoped campaign records and explicit approval state.
- Per-platform post schedules, idempotency keys, verified post IDs/permalinks, and cleanup status.
- Minimal publish audit events.

The schema intentionally has no access-token columns. OAuth tokens must be encrypted and held in a dedicated secret/token vault; the D1 row stores only an opaque reference. Every read/write query must be owner-scoped.

## Required before real publishing

1. Provision and test Cloudflare Access, D1, and private R2.
2. Implement official OAuth flows separately for Facebook/Instagram (Meta), TikTok, and Threads, including app review, redirect URIs, least-privilege scopes, token refresh/revocation, and platform publishing eligibility.
3. Add encrypted token vault storage and account ownership checks.
4. Implement queue/workflow consumers, retries, idempotency, quotas, rate limits, and per-platform media validation.
5. Obtain a user approval record for the exact campaign, connected account IDs, dates, cadence, schedule, and estimated generation spend.
6. Persist each platform result. Only a verified platform ID plus HTTPS permalink can mark a post published.
7. Run cleanup as a separate, owner-scoped task against EPLER AI temporary working assets only. Never delete original user media or assets for failed/unknown posts.

## Current boundary

No social OAuth provider is connected. No social token is stored. No queue is running. No post can be published by this state-machine module. No generation spend, publishing, or deletion is initiated by this code.


## Affiliate product-link placement

- Prefer a platform-native product-link / affiliate URL field when the official adapter confirms it accepts the supplied URL.
- Otherwise place the affiliate URL in the caption.
- Use both native field and caption only when the owner explicitly asks for both.
- A product-tag/catalog selector that requires a catalog item ID is not equivalent to a field accepting arbitrary affiliate URLs. The adapter must verify the catalog item and eligibility before tagging.
- The platform adapter must report the actual placement used, preserve the exact affiliate URL and tracking parameters, and disclose when a URL is not clickable in the selected surface.

## Campaign schedule validation hardening

The schedule planner now rejects impossible calendar dates, malformed posting times, duplicate selected platforms, duplicate platform-to-account mappings, and account entries without both a non-empty account ID and connection ID. Each selected platform must map to exactly one unambiguous account connection. The planner still emits at most 30 days per page; longer campaigns must be paged by the caller using `startDay` and must preserve the same approved plan snapshot and idempotency keys across pages.

Unit tests cover these invalid inputs. This is deterministic planning logic only: it does not prove a durable worker is running, that approvals are enforced by a live publisher, or that any social provider is connected.
